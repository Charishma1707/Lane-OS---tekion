import type { NotificationChannel } from '@prisma/client';
import type { NotificationProvider, OutgoingNotification } from '../../interfaces/notificationProvider';
import type { NotificationRepository } from '../../repositories/notification.repository';

/** Stores the notification so the customer sees it in the app's notification centre. */
export class InAppProvider implements NotificationProvider {
  readonly channel: NotificationChannel = 'IN_APP';

  constructor(private readonly notifications: NotificationRepository) {}

  async send(message: OutgoingNotification): Promise<void> {
    await this.notifications.create({ userId: message.userId, title: message.title, body: message.body, channel: 'IN_APP' });
  }
}
