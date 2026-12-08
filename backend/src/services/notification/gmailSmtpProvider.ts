import type { NotificationChannel } from '@prisma/client';
import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../../config/env';
import type { NotificationProvider, OutgoingNotification } from '../../interfaces/notificationProvider';
import type { NotificationRepository } from '../../repositories/notification.repository';

/**
 * Sends email through Gmail SMTP (use an app password, not the account password).
 * Every attempt is written to EmailLog, including SKIPPED ones when SMTP is not configured,
 * so the customer's "email history" page always tells the truth about what was and was not sent.
 */
export class GmailSmtpProvider implements NotificationProvider {
  readonly channel: NotificationChannel = 'EMAIL';
  private readonly transporter: Transporter | null;

  constructor(
    private readonly notifications: NotificationRepository,
    transporter?: Transporter,
  ) {
    this.transporter = transporter ?? GmailSmtpProvider.buildTransport();
  }

  private static buildTransport(): Transporter | null {
    if (!env.SMTP_USER || !env.SMTP_PASSWORD) return null;
    return nodemailer.createTransport({
      host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_PORT === 465,
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD },
    });
  }

  async send(message: OutgoingNotification): Promise<void> {
    const subject = message.emailSubject ?? message.title;
    const body = message.emailBody ?? message.body;
    const base = { userId: message.userId, toAddress: message.userEmail, subject, body };

    if (!this.transporter) {
      await this.notifications.logEmail({ ...base, status: 'SKIPPED', error: 'SMTP is not configured (set SMTP_USER and SMTP_PASSWORD)' });
      return;
    }
    try {
      await this.transporter.sendMail({ from: env.EMAIL_FROM, to: message.userEmail, subject, text: body, attachments: message.attachments });
      await this.notifications.logEmail({ ...base, status: 'SENT' });
    } catch (error) {
      // Email trouble must never break the repair workflow; record it and move on.
      await this.notifications.logEmail({ ...base, status: 'FAILED', error: (error as Error).message });
    }
  }
}
