/** Measured technician utilisation: the booked share of a shift, from real appointments. Nothing is assumed. */

export interface Shift { shiftStartMin: number; shiftEndMin: number }
export interface Booked { slotStart: Date; slotEnd: Date }

const minutes = (job: Booked) => Math.max(0, (job.slotEnd.getTime() - job.slotStart.getTime()) / 60_000);

/** Booked minutes over shift minutes, 0 to 1, rounded to two places. */
export function shareOfShift(shift: Shift, jobs: Booked[]): number {
  const length = shift.shiftEndMin - shift.shiftStartMin;
  if (length <= 0) return 0;
  const booked = jobs.reduce((sum, job) => sum + minutes(job), 0);
  return Math.min(1, Number((booked / length).toFixed(2)));
}

/** The same across a team: all booked minutes over all shift minutes. */
export function teamShare(shifts: Shift[], jobs: Booked[]): number {
  const length = shifts.reduce((sum, s) => sum + Math.max(0, s.shiftEndMin - s.shiftStartMin), 0);
  if (length <= 0) return 0;
  const booked = jobs.reduce((sum, job) => sum + minutes(job), 0);
  return Math.min(1, Number((booked / length).toFixed(2)));
}
