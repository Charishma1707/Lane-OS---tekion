import type { NotificationChannel } from '@prisma/client';
import type { NotificationProvider, OutgoingNotification } from '../../interfaces/notificationProvider';

/** `channels` limits where it goes (for example in-app only); without it every channel is used. */
export type NotifyInput = Omit<OutgoingNotification, 'userEmail'> & { userEmail?: string; channels?: NotificationChannel[] };

/** Fans one message out to every registered channel. A failing channel never blocks the others. */
export class NotificationDispatcher {
  constructor(
    private readonly providers: NotificationProvider[],
    private readonly resolveEmail: (userId: string) => Promise<string>,
  ) {}

  async notifyUser({ channels, ...input }: NotifyInput): Promise<void> {
    const message: OutgoingNotification = { ...input, userEmail: input.userEmail ?? (await this.resolveEmail(input.userId)) };
    const providers = channels ? this.providers.filter((p) => channels.includes(p.channel)) : this.providers;
    const results = await Promise.allSettled(providers.map((provider) => provider.send(message)));
    results.forEach((result, index) => {
      if (result.status === 'rejected') console.error(`Notification channel ${providers[index].channel} failed:`, result.reason);
    });
  }
}
