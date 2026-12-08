import type { ObservabilityRepository } from '../repositories/observability.repository';
import { istDateKey, istDayRange } from '../utils/time';
import { teamShare } from './utilization';

const DAY_MS = 24 * 60 * 60 * 1000;

const seconds = (values: (number | null)[]): number | null => {
  const known = values.filter((v): v is number => v != null);
  return known.length ? Number((known.reduce((a, b) => a + b, 0) / known.length / 1000).toFixed(1)) : null;
};
const ratio = (part: number, whole: number) => (whole ? Number((part / whole).toFixed(2)) : null);

/** The workflow a recorded run belongs to; every re-plan is REPLAN:<why>. */
const workflowOf = (trigger: string) => (trigger.startsWith('REPLAN:') ? 'REPLAN' : trigger);

/**
 * Dashboard figures over the last N days, computed on every request from what the system recorded: visits, agent runs,
 * disruptions and approvals. There are no stored or assumed numbers; a day with nothing recorded shows nothing.
 */
export class AnalyticsService {
  constructor(private readonly observability: ObservabilityRepository) {}

  async kpis(dealershipId: string, days: number) {
    const since = istDayRange(new Date(Date.now() - (days - 1) * DAY_MS)).start;
    const [visits, runs, disruptions, approvals, shifts] = await Promise.all([
      this.observability.visitsSince(dealershipId, since),
      this.observability.runsSince(since),
      this.observability.disruptionsSince(since),
      this.observability.approvalsSince(since),
      this.observability.shifts(dealershipId),
    ]);

    const keys = Array.from({ length: days }, (_, i) => istDateKey(new Date(since.getTime() + i * DAY_MS + DAY_MS / 2)));
    const today = istDateKey(new Date());
    const onDay = <T>(rows: T[], at: (row: T) => Date, key: string) => rows.filter((r) => istDateKey(at(r)) === key);
    const isReplan = (r: { trigger: string }) => workflowOf(r.trigger) === 'REPLAN';
    const settled = (d: (typeof disruptions)[number]) => d.status !== 'OPEN' && d.status !== 'AWAITING_APPROVAL';
    const withoutStaff = (d: (typeof disruptions)[number]) => settled(d) && d._count.approvals === 0;

    const series = keys.filter((key) => key <= today).map((key) => {
      const dayVisits = onDay(visits, (v) => v.slotStart, key);
      const dayRuns = onDay(runs, (r) => r.startedAt, key);
      const dayDisruptions = onDay(disruptions, (d) => d.createdAt, key);
      // Technicians on leave that day have no shift to fill.
      const working = shifts.filter((s) => !(s.leaveFrom && s.leaveUntil && s.leaveFrom.toISOString().slice(0, 10) <= key && key <= s.leaveUntil.toISOString().slice(0, 10)));
      return {
        date: `${key}T00:00:00+05:30`,
        appointments: dayVisits.length,
        technicianUtil: teamShare(working, dayVisits.filter((v) => v.technicianId)),
        agentRuns: dayRuns.length,
        replans: dayRuns.filter(isReplan).length,
        disruptions: dayDisruptions.length,
        disruptionsWithoutStaff: dayDisruptions.filter(withoutStaff).length,
        approvals: onDay(approvals, (a) => a.createdAt, key).length,
        bookingSec: seconds(dayRuns.filter((r) => r.trigger === 'BOOKING').map((r) => r.durationMs)),
        replanSec: seconds(dayRuns.filter(isReplan).map((r) => r.durationMs)),
      };
    });

    const byWorkflow = new Map<string, { runs: number; failed: number; durations: (number | null)[] }>();
    for (const r of runs) {
      const row = byWorkflow.get(workflowOf(r.trigger)) ?? { runs: 0, failed: 0, durations: [] };
      row.runs += 1;
      if (r.status === 'FAILED') row.failed += 1;
      row.durations.push(r.durationMs);
      byWorkflow.set(workflowOf(r.trigger), row);
    }
    const replanWhy = new Map<string, number>();
    for (const r of runs.filter(isReplan)) replanWhy.set(r.trigger.slice('REPLAN:'.length), (replanWhy.get(r.trigger.slice('REPLAN:'.length)) ?? 0) + 1);
    const settledTimes = disruptions.filter((d) => d.resolvedAt).map((d) => d.resolvedAt!.getTime() - d.createdAt.getTime());

    return {
      days,
      series,
      totals: {
        appointments: visits.length,
        agentRuns: runs.length,
        replans: runs.filter(isReplan).length,
        disruptions: disruptions.length,
        disruptionsWithoutStaff: disruptions.filter(withoutStaff).length,
        disruptionsOpen: disruptions.filter((d) => !settled(d)).length,
        approvals: approvals.length,
        approvalsDecided: approvals.filter((a) => a.decidedAt).length,
      },
      averages: {
        bookingSec: seconds(runs.filter((r) => r.trigger === 'BOOKING').map((r) => r.durationMs)),
        replanSec: seconds(runs.filter(isReplan).map((r) => r.durationMs)),
        partsAgentSec: seconds(runs.filter((r) => r.trigger === 'PARTS_AGENT').map((r) => r.durationMs)),
        technicianUtil: ratio(series.reduce((sum, d) => sum + d.technicianUtil, 0), series.length),
        minutesToSettleDisruption: settledTimes.length ? Math.round(settledTimes.reduce((a, b) => a + b, 0) / settledTimes.length / 60_000) : null,
        approvalsPerDisruption: ratio(disruptions.reduce((sum, d) => sum + d._count.approvals, 0), disruptions.length),
        approvalMinutes: (() => {
          const decided = approvals.filter((a) => a.decidedAt).map((a) => a.decidedAt!.getTime() - a.createdAt.getTime());
          return decided.length ? Math.round(decided.reduce((a, b) => a + b, 0) / decided.length / 60_000) : null;
        })(),
      },
      workflows: [...byWorkflow.entries()].map(([workflow, row]) => ({ workflow, runs: row.runs, failed: row.failed, avgSec: seconds(row.durations) })).sort((a, b) => b.runs - a.runs),
      replanReasons: [...replanWhy.entries()].map(([why, count]) => ({ why, count })).sort((a, b) => b.count - a.count),
      disruptionTypes: Object.entries(disruptions.reduce<Record<string, number>>((acc, d) => ({ ...acc, [d.type]: (acc[d.type] ?? 0) + 1 }), {})).map(([type, count]) => ({ type, count })),
    };
  }
}
