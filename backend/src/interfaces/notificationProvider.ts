import type { NotificationChannel } from '@prisma/client';

export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
}

export interface OutgoingNotification {
  userId: string;
  userEmail: string;
  title: string;
  body: string;
  emailSubject?: string; // falls back to the title
  emailBody?: string; // falls back to the body
  attachments?: EmailAttachment[]; // sent with the email only
}

/**
 * One delivery channel. Current: in-app and Gmail SMTP.
 * To add Twilio SMS or WhatsApp: implement this interface and register it in container.ts.
 * Nothing else changes: the dispatcher fans out to every registered provider.
 */
export interface NotificationProvider {
  readonly channel: NotificationChannel;
  send(message: OutgoingNotification): Promise<void>;
}
