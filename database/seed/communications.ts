/** In-app notifications, email history and audit logs. */
import { AppointmentStatus, NotificationChannel } from '@prisma/client';
import { addMinutes, chunk, notAfterNow, int, newId, pick } from './helpers';
import type { SeedContext } from './types';

const TEMPLATES: Record<string, (service: string) => { title: string; body: string }> = {
  CONFIRMED: (s) => ({ title: 'Appointment confirmed', body: `Your ${s} appointment is confirmed. We will keep you updated on the ETA.` }),
  IN_PROGRESS: (s) => ({ title: 'Repair in progress', body: `Our technician has started your ${s}. Track live progress in the app.` }),
  COMPLETED: (s) => ({ title: 'Vehicle ready for pickup', body: `Your ${s} is complete and the vehicle has passed quality check.` }),
  DELAYED: (s) => ({ title: 'Small delay on your service', body: `A part for your ${s} is delayed. We have found an alternative and updated your ETA.` }),
  PENDING: (s) => ({ title: 'Booking received', body: `We received your ${s} request and are scheduling it now.` }),
};

export async function seedNotifications(ctx: SeedContext): Promise<void> {
  const userByCustomer = new Map(ctx.customers.map((c) => [c.id, c]));
  const eligible = ctx.appointments.filter((a) => TEMPLATES[a.status]);

  const notifications = [];
  const emails = [];
  for (let i = 0; i < 200; i++) {
    const appt = pick(eligible);
    const customer = userByCustomer.get(appt.customerId)!;
    const { title, body } = TEMPLATES[appt.status](appt.serviceType);
    const createdAt = notAfterNow(addMinutes(appt.slotStart, -int(5, 600)));
    const alsoEmail = i % 3 === 0;

    notifications.push({
      id: newId(), userId: customer.userId, channel: NotificationChannel.IN_APP, title, body,
      createdAt, readAt: appt.status === AppointmentStatus.COMPLETED ? addMinutes(createdAt, int(5, 300)) : null,
    });
    if (alsoEmail && emails.length < 60) {
      emails.push({
        id: newId(), userId: customer.userId, toAddress: customer.email, subject: `LaneOS: ${title}`, body,
        status: 'SENT', createdAt,
      });
    }
  }
  for (const batch of chunk(notifications)) await ctx.prisma.notification.createMany({ data: batch });
  await ctx.prisma.emailLog.createMany({ data: emails });
}

export async function seedAuditLogs(ctx: SeedContext): Promise<void> {
  const actions: [string, string][] = [
    ['APPOINTMENT_CREATED', 'Appointment'], ['APPROVAL_DECIDED', 'Approval'],
    ['INVENTORY_UPDATED', 'InventoryItem'], ['TECHNICIAN_UPDATED', 'Technician'], ['LOGIN', 'User'],
  ];
  const rows = Array.from({ length: 40 }, () => {
    const [action, entity] = pick(actions);
    return {
      id: newId(), userId: pick(ctx.advisorUserIds), action, entity,
      detail: { source: 'seed' }, createdAt: addMinutes(new Date(), -int(10, 60 * 24 * 14)),
    };
  });
  await ctx.prisma.auditLog.createMany({ data: rows });
}
