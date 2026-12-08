const MAX_TEXT = 4000;
const MAX_ITEMS = 15;
const HIDDEN = new Set(['email', 'phone', 'password', 'passwordhash', 'token', 'apikey', 'authorization', 'database64']);

/** A short, JSON-safe copy of anything a workflow step may hold, for the developer view. No contact details or file contents. */
export function traceClean(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined || typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'string') return value.length <= MAX_TEXT ? value : `${value.slice(0, MAX_TEXT)}… (${value.length - MAX_TEXT} more characters)`;
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return `[${value.length} bytes]`;
  if (typeof value !== 'object') return String(value);
  if (depth >= 8) return '…';
  if (Array.isArray(value)) {
    const short = value.slice(0, MAX_ITEMS).map((item) => traceClean(item, depth + 1));
    return value.length <= MAX_ITEMS ? short : [...short, `… ${value.length - MAX_ITEMS} more`];
  }
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, HIDDEN.has(key.toLowerCase()) ? '[hidden]' : traceClean(item, depth + 1)]));
}

/** `traceClean` for a value stored as a JSON object. */
export const traceData = (value: unknown) => traceClean(value) as Record<string, unknown>;
