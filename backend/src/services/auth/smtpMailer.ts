import nodemailer, { type Transporter } from 'nodemailer';
import { env, isProduction } from '../../config/env';
import type { Mailer } from '../../interfaces/mailer';

/**
 * Account emails (verification codes, invitations).
 * With SMTP configured it sends through Gmail. Without it, in development the message is printed to the
 * server log so you can copy the code or link; in production it fails loudly instead of pretending.
 */
export class SmtpMailer implements Mailer {
  private readonly transporter: Transporter | null;

  constructor(transporter?: Transporter) {
    this.transporter = transporter ?? (env.SMTP_USER && env.SMTP_PASSWORD
      ? nodemailer.createTransport({ host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_PORT === 465, auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } })
      : null);
  }

  async send(to: string, subject: string, text: string): Promise<void> {
    if (this.transporter) {
      await this.transporter.sendMail({ from: env.EMAIL_FROM, to, subject, text });
      return;
    }
    if (isProduction) throw new Error('Email is not configured (set SMTP_USER and SMTP_PASSWORD)');
    console.warn(`\n[DEV EMAIL - SMTP not configured]\nTo: ${to}\nSubject: ${subject}\n${text}\n`);
  }
}
