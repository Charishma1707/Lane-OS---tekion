/** Sends one plain-text email. A console logger stands in when SMTP is not configured. */
export interface Mailer {
  send(to: string, subject: string, text: string): Promise<void>;
}
