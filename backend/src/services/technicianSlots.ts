import { addMinutes } from '../utils/time';

const STEP_MIN = 30;

export interface Busy { start: Date; end: Date; technicianId: string | null; bayId: string | null }

export interface FreeAsk {
  dayStart: Date; // IST midnight of the day asked about
  shiftStartMin: number;
  shiftEndMin: number;
  durationMin: number;
  now: Date;
  technicianId: string;
  bayIds: string[]; // bays that can be used at all
  busy: Busy[];
}

/** Times a visit of this length could start: the technician is free and so is at least one bay. */
export function freeStarts({ dayStart, shiftStartMin, shiftEndMin, durationMin, now, technicianId, bayIds, busy }: FreeAsk): Date[] {
  const found: Date[] = [];
  for (let minute = shiftStartMin; minute + durationMin <= shiftEndMin; minute += STEP_MIN) {
    const start = addMinutes(dayStart, minute);
    if (start <= now) continue;
    const end = addMinutes(start, durationMin);
    const clashing = busy.filter((b) => b.start < end && b.end > start);
    if (clashing.some((b) => b.technicianId === technicianId)) continue;
    if (!bayIds.some((bay) => !clashing.some((b) => b.bayId === bay))) continue;
    found.push(start);
  }
  return found;
}
