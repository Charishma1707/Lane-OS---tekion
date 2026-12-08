/** Display helpers. Dealership times are always shown in India time, whatever the browser's zone. */
const IST = 'Asia/Kolkata';

/** Whole rupees with Indian digit grouping, e.g. ₹1,25,000. */
export const formatInr = (amount: number): string =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount);

/** Time of day in India, e.g. 3:30 PM. */
export const formatTime = (iso: string | Date): string =>
  new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: IST }).format(new Date(iso)).toUpperCase();

/** Today's date in India, as YYYY-MM-DD. */
export const todayIst = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: IST }).format(new Date());

/** Short day and date in India, e.g. Mon, 8 Dec. */
export const formatDay = (iso: string | Date): string =>
  new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: IST }).format(new Date(iso));

/** Month and year in India, e.g. Dec 2026. */
export const formatMonthYear = (iso: string | Date): string =>
  new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric', timeZone: IST }).format(new Date(iso));

/** Day and time together, e.g. Mon, 8 Dec, 3:30 PM. */
export const formatDayTime = (iso: string | Date): string => `${formatDay(iso)}, ${formatTime(iso)}`;

/** Minutes as "45 min", "2 h" or "1 h 15 min". */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

/** Minutes since IST midnight -> "1:35 PM" (the AI service speaks in these). */
export function formatMinuteOfDay(minute: number): string {
  const hours = Math.floor(minute / 60) % 24;
  const mins = minute % 60;
  return `${hours % 12 || 12}:${String(mins).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`;
}

/** A number with its sign, e.g. +15 or -5. */
export const signed = (value: number): string => `${value > 0 ? '+' : ''}${value}`;

/** How long ago, in words; the date once it is more than a day old. */
export function timeAgo(iso: string): string {
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h ago`;
  return formatDay(iso);
}

/** A 0 to 1 ratio as a whole percentage. */
export const percent = (ratio: number): string => `${Math.round(ratio * 100)}%`;

/** "BRAKE_PAD_WEAR" or "PART_TRANSFER" -> "Part transfer" */
export const humanize = (value: string): string => {
  const words = value.replaceAll('_', ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** Minute of the day (0-1439) in India time for an ISO timestamp; the lane board lays jobs out on this axis. */
export function minuteOfDayIST(iso: string | Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: IST }).formatToParts(new Date(iso));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return (get('hour') % 24) * 60 + get('minute');
}

/** Diagnoses saved earlier carry a working figure that customers and technicians should not see. */
export const plainExplanation = (text: string): string => text.replace(/\s*\(signal strength \d+%\)/gi, '');

/** Service-guide text without markdown marks (bold, code, headings), for showing as plain words. */
export const plainText = (text: string): string =>
  text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/^#{1,6}\s+/gm, '');
