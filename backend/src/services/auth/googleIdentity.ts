import { env } from '../../config/env';
import { UnauthorizedError } from '../../errors/AppError';

export interface GoogleProfile { email: string; name: string }
/** Turns a Supabase access token into a Google-verified person, or throws. */
export type GoogleIdentityVerifier = (accessToken: string) => Promise<GoogleProfile>;

interface SupabaseUser {
  email?: string;
  user_metadata?: { full_name?: string; name?: string };
  identities?: { provider: string; identity_data?: { email?: string; email_verified?: boolean } }[];
}

/** Accepts only accounts that Google itself vouches for: a Google identity with the same, verified, email address. */
export function readGoogleProfile(user: SupabaseUser): GoogleProfile {
  const email = user.email?.toLowerCase();
  const google = user.identities?.find((i) => i.provider === 'google' && i.identity_data?.email?.toLowerCase() === email);
  if (!email || !google?.identity_data?.email_verified) throw new UnauthorizedError('Google could not confirm this account');
  return { email, name: user.user_metadata?.full_name || user.user_metadata?.name || email.split('@')[0] };
}

export const supabaseGoogleVerifier: GoogleIdentityVerifier = async (accessToken) => {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) throw new UnauthorizedError('Google sign-in is not set up');
  // Supabase checks the signature and expiry; we never trust the token's contents ourselves.
  const response = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_SERVICE_KEY, Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw new UnauthorizedError('Google sign-in failed. Please try again.');
  return readGoogleProfile((await response.json()) as SupabaseUser);
};
