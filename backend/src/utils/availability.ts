import { istDateKey } from './time';

/**
 * Leave and bay maintenance are kept as days. With days, only those days count, whatever today's status says; without
 * them the status alone decides, which is how leave worked before it had days.
 */
type Leave = { status: string; leaveFrom: Date | null; leaveUntil: Date | null };
type Maintenance = { status: string; maintenanceFrom: Date | null; maintenanceUntil: Date | null };

/** A DATE column comes back as midnight UTC of that day. */
const keyOf = (date: Date) => date.toISOString().slice(0, 10);
const within = (key: string, from: Date, until: Date) => keyOf(from) <= key && key <= keyOf(until);

/** The India calendar day (YYYY-MM-DD) a moment falls on. */
export const dayKeyOf = (moment: Date) => istDateKey(moment);

/** Whether the technician is on leave on this India calendar day. */
export function onLeaveOn(technician: Leave, dayKey: string): boolean {
  const { leaveFrom, leaveUntil } = technician;
  return leaveFrom && leaveUntil ? within(dayKey, leaveFrom, leaveUntil) : technician.status === 'ON_LEAVE';
}

/** Whether the bay is under maintenance on this India calendar day. */
export function bayOutOn(bay: Maintenance, dayKey: string): boolean {
  const { maintenanceFrom, maintenanceUntil } = bay;
  return maintenanceFrom && maintenanceUntil ? within(dayKey, maintenanceFrom, maintenanceUntil) : bay.status === 'MAINTENANCE';
}

/** Days from the admin's form (YYYY-MM-DD) as DATE values, and the moments they cover in India. */
export const dateOnly = (key: string) => new Date(`${key}T00:00:00Z`);
