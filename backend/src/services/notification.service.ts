import type { NotificationRepository } from '../repositories/notification.repository';
import type { AuthUser } from '../types/auth';
import { pageMeta, parsePagination } from '../utils/pagination';
import { isStaff } from './access';

/** Read side of notifications. Sending is handled by the notification providers. */
export class NotificationService {
  constructor(private readonly notifications: NotificationRepository) {}

  async list(actor: AuthUser, query: Record<string, unknown>) {
    const pagination = parsePagination(query, 20);
    const [items, total, unread] = await this.notifications.listForUser(actor.id, pagination.skip, pagination.take);
    return { items, unread, meta: pageMeta(pagination, total) };
  }

  async markRead(actor: AuthUser, id: string) {
    await this.notifications.markRead(id, actor.id);
  }

  async markAllRead(actor: AuthUser) {
    await this.notifications.markAllRead(actor.id);
  }

  /** Customers see their own email history; staff see everything. */
  emailHistory(actor: AuthUser) {
    return this.notifications.listEmails(isStaff(actor) ? undefined : actor.id, 100);
  }
}
