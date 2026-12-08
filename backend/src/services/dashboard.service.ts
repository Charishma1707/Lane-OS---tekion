import type { AppointmentRepository } from '../repositories/appointment.repository';
import type { ApprovalRepository } from '../repositories/approval.repository';
import type { InventoryRepository } from '../repositories/inventory.repository';
import type { ResourceRepository } from '../repositories/resource.repository';
import { istDayRange } from '../utils/time';
import { teamShare } from './utilization';

const percent = (part: number, whole: number): number => (whole === 0 ? 0 : Math.round((part / whole) * 100));

/** Aggregates the headline numbers for the dealer dashboard. */
export class DashboardService {
  constructor(
    private readonly appointments: AppointmentRepository,
    private readonly resources: ResourceRepository,
    private readonly inventory: InventoryRepository,
    private readonly approvals: ApprovalRepository,
  ) {}

  async summary(dealershipId: string) {
    const range = istDayRange();
    const [statusCounts, walkIns, techCounts, bayCounts, stock, lowStock, pendingByKind, shifts, booked] = await Promise.all([
      this.appointments.countByStatus(range),
      this.appointments.countWalkIns(range),
      this.resources.technicianCounts(dealershipId),
      this.resources.bayCounts(dealershipId),
      this.inventory.totals(dealershipId),
      this.inventory.lowStockCount(dealershipId),
      this.approvals.pendingByKind(),
      this.resources.shifts(dealershipId),
      this.resources.bookedJobs(dealershipId, range),
    ]);
    // Measured: the booked share of today's shifts of the technicians at work.
    const working = shifts.filter((t) => t.status === 'ON_SHIFT');
    const workingIds = new Set(working.map((t) => t.id));
    const utilization = teamShare(working, booked.filter((b) => b.technicianId && workingIds.has(b.technicianId)));

    const byStatus = Object.fromEntries(statusCounts.map((row) => [row.status, row._count._all]));
    const totalToday = statusCounts.reduce((sum, row) => sum + row._count._all, 0);
    const totalBays = bayCounts.reduce((sum, row) => sum + row._count._all, 0);
    // Measured: bays with at least one job booked today, not a stored flag.
    const occupied = new Set(booked.map((b) => b.bayId).filter(Boolean)).size;
    const totalTechs = techCounts.reduce((sum, row) => sum + row._count._all, 0);
    const onShift = techCounts.find((row) => row.status === 'ON_SHIFT');

    return {
      appointmentsToday: {
        total: totalToday,
        confirmed: byStatus.CONFIRMED ?? 0,
        inProgress: byStatus.IN_PROGRESS ?? 0,
        pending: byStatus.PENDING ?? 0,
        delayed: byStatus.DELAYED ?? 0,
        completed: byStatus.COMPLETED ?? 0,
      },
      walkInsToday: walkIns,
      bays: { total: totalBays, occupied, occupancyPercent: percent(occupied, totalBays) },
      technicians: {
        total: totalTechs,
        onShift: onShift?._count._all ?? 0,
        averageUtilizationPercent: Math.round(utilization * 100),
      },
      parts: { availabilityPercent: percent(stock.inStock, stock.total), lowStockItems: lowStock },
      approvalsPending: {
        total: pendingByKind.reduce((sum, row) => sum + row._count._all, 0),
        byKind: Object.fromEntries(pendingByKind.map((row) => [row.kind, row._count._all])),
      },
    };
  }
}
