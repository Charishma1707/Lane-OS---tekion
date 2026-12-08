const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const PENDING = 'laneos-google-pending';

export const googleEnabled = Boolean(SUPABASE_URL);

/** Sends the browser to Google through Supabase. It comes back to /auth/callback. */
export function startGoogleSignIn(): void {
  sessionStorage.setItem(PENDING, '1');
  const back = encodeURIComponent(`${window.location.origin}/auth/callback`);
  window.location.assign(`${SUPABASE_URL}/auth/v1/authorize?provider=google&redirect_to=${back}`);
}

/** True once, and only in the tab that started the sign-in, so a link sent by someone else cannot sign you into their account. */
export function takePendingSignIn(): boolean {
  const pending = sessionStorage.getItem(PENDING) === '1';
  sessionStorage.removeItem(PENDING);
  return pending;
}
