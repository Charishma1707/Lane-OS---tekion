/** Repair timelines, repair photos, repair history (retrieval corpus) and invoices. */
import { AppointmentStatus, RepairStage } from '@prisma/client';
import { SERVICES } from './catalog';
import { addMinutes, chunk, int, istDate, newId, pick } from './helpers';
import type { SeedContext } from './types';

const STAGE_ORDER: RepairStage[] = [
  RepairStage.VEHICLE_RECEIVED,
  RepairStage.DIAGNOSIS_COMPLETE,
  RepairStage.REPAIR_IN_PROGRESS,
  RepairStage.QUALITY_CHECK,
  RepairStage.VEHICLE_READY,
];

const STAGE_NOTES: Record<RepairStage, string> = {
  VEHICLE_RECEIVED: 'Vehicle received at the service desk and job card opened.',
  DIAGNOSIS_COMPLETE: 'Diagnosis confirmed and required parts reserved.',
  REPAIR_IN_PROGRESS: 'Technician started the repair.',
  QUALITY_CHECK: 'Repair finished, quality inspection and road test in progress.',
  VEHICLE_READY: 'Vehicle is ready for pickup.',
  INSPECTION_STARTED: 'Inspection started.',
  WAITING_FOR_PARTS: 'Waiting for a part to arrive.',
  WAITING_FOR_APPROVAL: 'Waiting for approval from the service team.',
  DELIVERED: 'Vehicle delivered to the customer.',
};

/** How far along the timeline a repair is, by appointment status. */
function stagesFor(status: AppointmentStatus, isDemo: boolean): RepairStage[] | null {
  if (isDemo) return STAGE_ORDER.slice(0, 2); // dropped off, diagnosis done, waiting for the part
  if (status === AppointmentStatus.COMPLETED) return STAGE_ORDER;
  if (status === AppointmentStatus.IN_PROGRESS) return STAGE_ORDER.slice(0, 3);
  return null;
}

export async function seedRepairs(ctx: SeedContext): Promise<void> {
  const repairs = [];
  const events: { id: string; repairId: string; stage: RepairStage; note: string; createdAt: Date }[] = [];
  const images = [];

  for (const appt of ctx.appointments) {
    const stages = stagesFor(appt.status, appt.isDemo);
    if (!stages) continue;
    const repairId = newId();
    repairs.push({ id: repairId, appointmentId: appt.id, stage: stages[stages.length - 1] });

    stages.forEach((stage, index) => {
      events.push({
        id: newId(), repairId, stage, note: STAGE_NOTES[stage],
        createdAt: addMinutes(appt.slotStart, index * Math.max(10, Math.round((appt.slotEnd.getTime() - appt.slotStart.getTime()) / 60_000 / 5))),
      });
    });

    // Technician photos on in-progress jobs so the customer timeline has media.
    if (appt.status === AppointmentStatus.IN_PROGRESS) {
      images.push({
        id: newId(), repairId, kind: 'PHOTO', caption: `Technician photo: ${appt.serviceType}`,
        url: `https://picsum.photos/seed/${appt.id.slice(0, 8)}/640/420`, createdAt: addMinutes(appt.slotStart, 30),
      });
    }
  }

  await ctx.prisma.repair.createMany({ data: repairs });
  for (const batch of chunk(events)) await ctx.prisma.repairEvent.createMany({ data: batch });
  await ctx.prisma.repairImage.createMany({ data: images });
}

/** 300 historical repairs across vehicles. The AI uses these for "retrieval agreement" in confidence scoring. */
export async function seedRepairHistory(ctx: SeedContext): Promise<void> {
  const rows = Array.from({ length: 300 }, () => {
    const vehicle = pick(ctx.vehicles);
    const service = pick(SERVICES);
    return {
      id: newId(), vehicleId: vehicle.id, fault: service.fault,
      summary: `${service.serviceType} completed. ${pick(service.complaints)}`,
      costInr: service.laborInr + int(800, 7000),
      performedAt: istDate(-int(35, 700), 11),
    };
  });
  for (const batch of chunk(rows)) await ctx.prisma.repairHistory.createMany({ data: batch });
}

export async function seedInvoices(ctx: SeedContext): Promise<void> {
  const rows = ctx.appointments
    .filter((a) => a.status === AppointmentStatus.COMPLETED)
    .map((appt) => {
      const service = SERVICES.find((s) => s.fault === appt.fault)!;
      const partsCost = int(600, 6500);
      const lines = [
        { description: `Labour: ${service.serviceType}`, amountInr: service.laborInr },
        { description: 'Parts and consumables', amountInr: partsCost },
      ];
      const subtotal = lines.reduce((sum, line) => sum + line.amountInr, 0);
      const gst = Math.round(subtotal * 0.18);
      lines.push({ description: 'GST 18%', amountInr: gst });
      return { id: newId(), appointmentId: appt.id, lines, totalInr: subtotal + gst, issuedAt: appt.slotEnd };
    });
  for (const batch of chunk(rows)) await ctx.prisma.invoice.createMany({ data: batch });
}
