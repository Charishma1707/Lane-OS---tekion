import { INSPECTION_FAULT, requirementFor } from '../../config/serviceCatalog';
import type { TwinRepository } from '../../repositories/twin.repository';
import type { TwinJob, TwinSnapshot } from '../../types/ai';
import { bayOutOn, dayKeyOf, onLeaveOn } from '../../utils/availability';

const SISTER_TRANSFER_LEAD_MIN: Record<string, number> = { Mumbai: 60, Nashik: 40 };
const DEFAULT_TRANSFER_LEAD_MIN = 75;

export interface DayWindow {
  start: Date;
  end: Date;
}

export interface BuiltSnapshot {
  snapshot: TwinSnapshot;
  /** Sister dealership name -> id, so an approved transfer can decrement the right stock row. */
  dealershipIdByName: Map<string, string>;
  window: DayWindow;
}

/** Turns database rows into the minutes-since-midnight snapshot the AI service expects. */
export class TwinSnapshotBuilder {
  constructor(private readonly twin: TwinRepository) {}

  /** Minutes since the start of the plan day (IST midnight). */
  static minutesOf(date: Date, window: DayWindow): number {
    return Math.round((date.getTime() - window.start.getTime()) / 60_000);
  }

  static dateAt(minutes: number, window: DayWindow): Date {
    return new Date(window.start.getTime() + minutes * 60_000);
  }

  async build(dealershipId: string, window: DayWindow, nowMin: number, extraPartIds: string[] = []): Promise<BuiltSnapshot> {
    const [appointments, technicians, bays, suppliers, services] = await Promise.all([
      this.twin.activeAppointments(dealershipId, window),
      this.twin.technicians(dealershipId),
      this.twin.bays(dealershipId),
      this.twin.suppliers(),
      this.twin.serviceRequirements(),
    ]);
    const serviceByName = new Map(services.map((s) => [s.name, s]));

    const jobs: TwinJob[] = appointments.map((a) => {
      const requirement = serviceByName.get(a.serviceType) ?? requirementFor(a.serviceType);
      const order = a.supplierOrders[0];
      return {
        appointmentId: a.id, label: a.serviceType, customerName: a.customer.user.name, language: a.customer.user.language,
        vehicleLabel: `${a.vehicle.make} ${a.vehicle.model}`, skill: requirement.skill, bayKind: requirement.bayKind,
        durationMin: Math.round((a.slotEnd.getTime() - a.slotStart.getTime()) / 60_000), status: a.status,
        techId: a.technicianId, bayId: a.bayId,
        startMin: a.technicianId ? TwinSnapshotBuilder.minutesOf(a.slotStart, window) : null,
        endMin: a.technicianId ? TwinSnapshotBuilder.minutesOf(a.slotEnd, window) : null,
        partIds: a.diagnosis?.parts.map((p) => p.partId) ?? [],
        partsReadyMin: order ? TwinSnapshotBuilder.minutesOf(order.promisedAt, window) : null,
        promisedEndMin: TwinSnapshotBuilder.minutesOf(a.slotEnd, window),
        severity: a.diagnosis?.severity, diagnosisConfidence: a.diagnosis?.fault === INSPECTION_FAULT ? null : (a.diagnosis?.confidence ?? null),
      };
    });

    const partIds = [...new Set([...jobs.flatMap((j) => j.partIds), ...extraPartIds])];
    const [parts, own, sisters] = partIds.length
      ? await Promise.all([this.twin.parts(partIds), this.twin.ownStock(dealershipId, partIds), this.twin.sisterStock(dealershipId, partIds)])
      : [[], [], []];
    const stockByPart = new Map(own.map((i) => [i.partId, i.quantity]));

    const dealershipIdByName = new Map<string, string>();
    const stockLocations = sisters.map((item) => {
      dealershipIdByName.set(item.dealership.name, item.dealership.id);
      const [name, area = item.dealership.city] = item.dealership.name.replace(')', '').split(' (');
      return {
        kind: 'SISTER_DEALER', name, city: area, partId: item.partId, quantity: item.quantity,
        transferLeadMin: SISTER_TRANSFER_LEAD_MIN[item.dealership.city] ?? DEFAULT_TRANSFER_LEAD_MIN,
      };
    });

    const dayKey = dayKeyOf(window.start); // leave and maintenance count only on their own days
    const snapshot: TwinSnapshot = {
      nowMin,
      technicians: technicians.map((t) => ({
        id: t.id, name: t.name, skills: t.skills, available: !onLeaveOn(t, dayKey),
        shiftStartMin: t.shiftStartMin, shiftEndMin: t.shiftEndMin,
        languages: t.languages ?? [],
        rating: t.ratings?.length ? t.ratings.reduce((sum, r) => sum + r.stars, 0) / t.ratings.length : null,
      })),
      bays: bays.map((b) => ({ id: b.id, code: b.code, kind: b.kind, available: !bayOutOn(b, dayKey) })),
      jobs,
      parts: parts.map((p) => ({
        partId: p.id, sku: p.sku, name: p.name, unitPriceInr: p.unitPriceInr, safetyCritical: p.safetyCritical, ownStock: stockByPart.get(p.id) ?? 0,
      })),
      stockLocations,
      suppliers: suppliers.map((s) => ({
        id: s.id, name: s.name, kind: s.kind, city: s.city, leadTimeHrs: s.leadTimeHrs, reliability: s.reliability,
      })),
    };
    return { snapshot, dealershipIdByName, window };
  }
}
