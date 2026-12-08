/**
 * Greedy per-day bay planner used only to produce a believable, conflict-free seed schedule.
 * (Runtime scheduling is done by the OR-Tools solver in ai-agents; this just fills history.)
 */
import { addMinutes, istDate } from './helpers';

const BUFFER_MINUTES = 15; // cleaning / handover between jobs
const DAY_END_HOUR = 18;

export interface PlannedSlot {
  bayIndex: number;
  start: Date;
  end: Date;
}

interface Reservation {
  bayIndex: number;
  start: Date;
  end: Date;
}

export class DayPlanner {
  private readonly cursors: Date[];
  private readonly jobCounts: number[];
  private readonly dayEnd: Date;

  constructor(
    dayOffset: number,
    private readonly bayCount: number,
    private readonly jobCapByBay: Map<number, number> = new Map(),
    private readonly reservations: Reservation[] = [],
  ) {
    this.cursors = Array.from({ length: bayCount }, () => istDate(dayOffset, 9, 0));
    this.jobCounts = Array.from({ length: bayCount }, () => 0);
    this.dayEnd = istDate(dayOffset, DAY_END_HOUR, 0);
  }

  /** Returns the earliest feasible slot over the allowed bays, or null if the day is full. */
  place(minutes: number, allowedBays?: number[], jitterMinutes = 0): PlannedSlot | null {
    const candidates = (allowedBays ?? Array.from({ length: this.bayCount }, (_, i) => i))
      .filter((bay) => this.jobCounts[bay] < (this.jobCapByBay.get(bay) ?? Infinity))
      .map((bay) => this.earliestSlot(bay, minutes, jitterMinutes))
      .filter((slot): slot is PlannedSlot => slot !== null)
      .sort((a, b) => a.start.getTime() - b.start.getTime());

    const best = candidates[0];
    if (!best) return null;
    this.cursors[best.bayIndex] = addMinutes(best.end, BUFFER_MINUTES);
    this.jobCounts[best.bayIndex] += 1;
    return best;
  }

  private earliestSlot(bayIndex: number, minutes: number, jitterMinutes: number): PlannedSlot | null {
    let start = addMinutes(this.cursors[bayIndex], bayIndex === 0 ? 0 : jitterMinutes);
    let end = addMinutes(start, minutes);

    for (const reserved of this.reservations.filter((r) => r.bayIndex === bayIndex)) {
      const overlaps = start < reserved.end && end > reserved.start;
      if (overlaps) {
        start = addMinutes(reserved.end, BUFFER_MINUTES);
        end = addMinutes(start, minutes);
      }
    }
    return end <= this.dayEnd ? { bayIndex, start, end } : null;
  }
}
