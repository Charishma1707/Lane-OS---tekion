import { env } from '../../config/env';

/**
 * "Now" as minutes since IST midnight. In demo mode (SIM_NOW_MINUTE >= 0) the clock is pinned to 11:00 AM,
 * the time used for the parts-delay demonstration, so the demo works at any real time of day.
 */
export function currentMinuteOfDay(now: Date = new Date()): number {
  if (env.SIM_NOW_MINUTE >= 0) return env.SIM_NOW_MINUTE;
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.getUTCHours() * 60 + ist.getUTCMinutes();
}
