/**
 * Runs the service reminders once each morning (India time). A light timer inside the API, so no extra service is needed;
 * the run is recorded, so a restart the same day does not send twice.
 */
const IST_MS = 330 * 60_000;
const CHECK_EVERY_MS = 15 * 60_000;

const istDay = (date: Date) => new Date(date.getTime() + IST_MS).toISOString().slice(0, 10);
const istHour = (date: Date) => new Date(date.getTime() + IST_MS).getUTCHours();

/** True once a day, from `hourIst` (India time) onwards, if no run has happened yet that day. */
export function shouldRunNow(now: Date, lastRunAt: Date | null, hourIst: number): boolean {
  if (istHour(now) < hourIst) return false;
  return !lastRunAt || istDay(lastRunAt) !== istDay(now);
}

/** Checks every 15 minutes whether today's reminder run is due and starts it. Returns a function that stops the timer. */
export function scheduleDailyReminders(
  reminders: { start(): { started: boolean } },
  lastRunAt: () => Promise<Date | null>,
  hourIst: number,
): () => void {
  const check = async () => {
    try {
      if (shouldRunNow(new Date(), await lastRunAt(), hourIst) && reminders.start().started) console.log('Daily service reminders started');
    } catch (error) {
      console.error('Could not check the daily service reminders:', (error as Error).message);
    }
  };
  const timer = setInterval(check, CHECK_EVERY_MS);
  timer.unref();
  void check();
  return () => clearInterval(timer);
}
