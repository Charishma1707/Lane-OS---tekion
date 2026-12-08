import type { NotificationChannel, PrismaClient } from '@prisma/client';

/** In-app notifications and the email delivery log. */
export class NotificationRepository {
  constructor(private readonly db: PrismaClient) {}

  listForUser(userId: string, skip: number, take: number) {
    return this.db.$transaction([
      this.db.notification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, skip, take }),
      this.db.notification.count({ where: { userId } }),
      this.db.notification.count({ where: { userId, readAt: null } }),
    ]);
  }

  create(data: { userId: string; title: string; body: string; channel?: NotificationChannel }) {
    return this.db.notification.create({ data });
  }

  markRead(id: string, userId: string) {
    return this.db.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
  }

  markAllRead(userId: string) {
    return this.db.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
  }

  logEmail(data: { userId?: string; toAddress: string; subject: string; body: string; status: string; error?: string }) {
    return this.db.emailLog.create({ data });
  }

  listEmails(userId: string | undefined, take: number) {
    return this.db.emailLog.findMany({ where: userId ? { userId } : {}, orderBy: { createdAt: 'desc' }, take });
  }
}
