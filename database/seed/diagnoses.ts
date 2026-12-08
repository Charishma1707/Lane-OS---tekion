/** Complaints, AI diagnoses and their required parts. Must run before appointments are inserted. */
import { addMinutes, chunk, notAfterNow, faker, int, newId, pick } from './helpers';
import type { AppointmentSpec } from './appointments';
import type { SeedContext } from './types';

const round2 = (n: number): number => Math.round(n * 100) / 100;

function confidenceFor(spec: AppointmentSpec): { value: number; parts: Record<string, number> } {
  // The demo diagnosis lands exactly on the 95% threshold after the customer adds a photo.
  const base = spec.isDemo ? 0.96 : 0.7 + faker.number.float() * 0.29;
  const vision = round2(Math.min(0.99, base + (faker.number.float() - 0.5) * 0.06));
  const retrieval = round2(Math.min(0.99, base + (faker.number.float() - 0.5) * 0.06));
  const partFit = round2(Math.min(0.99, base + 0.02));
  const value = spec.isDemo ? 0.96 : round2(0.4 * vision + 0.35 * retrieval + 0.25 * partFit);
  return { value, parts: { vision, retrieval, partFit } };
}

export async function persistDiagnoses(ctx: SeedContext, specs: AppointmentSpec[]): Promise<void> {
  const complaints = [];
  const diagnoses = [];
  const diagnosisParts = [];

  for (const spec of specs.filter((s) => s.wantsDiagnosis)) {
    const vehicle = ctx.vehicles.find((v) => v.id === spec.vehicleId)!;
    const part = ctx.parts.find((p) => p.model === vehicle.model && p.partCode === spec.service.partCode);
    const complaintId = newId();
    const diagnosisId = newId();
    const confidence = confidenceFor(spec);
    const createdAt = notAfterNow(addMinutes(spec.slotStart, -int(1, 3) * 24 * 60));

    complaints.push({
      id: complaintId, customerId: spec.customerId, vehicleId: spec.vehicleId,
      text: spec.isDemo ? 'My brakes make a squeaking noise.' : pick(spec.service.complaints),
      language: pick(['en', 'en', 'hi']), createdAt,
    });
    diagnoses.push({
      id: diagnosisId, complaintId, fault: spec.fault, severity: spec.service.severity,
      confidence: confidence.value, confidenceBreakdown: confidence.parts,
      estimatedMinutes: spec.service.minutes,
      estimatedCostInr: spec.service.laborInr + Math.round((part?.priceInr ?? 1000) * 1.1),
      requiresApproval: Boolean(part?.safetyCritical) || confidence.value < 0.95,
      explanation: `${spec.fault} is the most likely cause based on the symptom description, ` +
        `${confidence.parts.retrieval >= 0.9 ? 'strong agreement with similar past repairs' : 'partial agreement with similar past repairs'}, ` +
        `and part-fit rules for this vehicle.`,
      createdAt,
    });
    if (part) diagnosisParts.push({ id: newId(), diagnosisId, partId: part.id, quantity: 1, fitScore: round2(confidence.parts.partFit) });
    spec.diagnosisId = diagnosisId;
  }

  for (const batch of chunk(complaints)) await ctx.prisma.complaint.createMany({ data: batch });
  for (const batch of chunk(diagnoses)) await ctx.prisma.diagnosis.createMany({ data: batch });
  for (const batch of chunk(diagnosisParts)) await ctx.prisma.diagnosisPart.createMany({ data: batch });
}
