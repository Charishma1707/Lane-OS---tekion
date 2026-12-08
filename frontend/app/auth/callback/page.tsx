'use client';

import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { takePendingSignIn } from '@/lib/google';
import { useT } from '@/lib/i18n/I18nProvider';
import { authService } from '@/services/auth';
import { homePathFor, useAuthStore } from '@/store/auth';

/** Google returns here with a short-lived token in the address; it is exchanged for a LaneOS session at once. */
export default function GoogleCallbackPage() {
  const t = useT();
  const router = useRouter();
  const login = useAuthStore((s) => s.login);
  const done = useRef(false);

  useEffect(() => {
    if (done.current) return;
    done.current = true;
    const accessToken = new URLSearchParams(window.location.hash.slice(1)).get('access_token');
    window.history.replaceState(null, '', window.location.pathname); // do not leave the token in history
    const fail = (message: string) => { toast.error(message); router.replace('/login'); };
    if (!takePendingSignIn() || !accessToken) return fail(t('auth.googleFailed'));
    authService.google(accessToken)
      .then(({ token, user }) => { login(token, user); router.replace(homePathFor(user.role)); })
      .catch((error: Error) => fail(error.message));
  }, [login, router, t]);

  return (
    <main className="grid min-h-screen place-items-center" role="status">
      <p className="flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" aria-hidden />{t('auth.signingIn')}</p>
    </main>
  );
}
