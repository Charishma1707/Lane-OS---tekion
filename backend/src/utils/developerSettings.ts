import { z } from 'zod';

/**
 * Checks the developer account settings only when `npm run developer:create` needs them.
 * Why not at server start: a typo in an optional setting used by one script must never stop the whole app from running.
 */
export function readDeveloperSettings(raw: { DEVELOPER_EMAIL?: string; DEVELOPER_PASSWORD?: string }):
  { ok: true; email: string; password: string } | { ok: false; problem: string } {
  const email = raw.DEVELOPER_EMAIL?.trim().toLowerCase();
  const password = raw.DEVELOPER_PASSWORD ?? '';
  if (!email) return { ok: false, problem: 'Add DEVELOPER_EMAIL=you@example.com to backend/.env first.' };
  if (!z.string().email().safeParse(email).success) {
    return { ok: false, problem: 'DEVELOPER_EMAIL is not a valid email. Put only the email on that line, and the password on its own DEVELOPER_PASSWORD line.' };
  }
  if (password.length < 10) return { ok: false, problem: 'DEVELOPER_PASSWORD must be at least 10 characters, on its own line in backend/.env.' };
  return { ok: true, email, password };
}
