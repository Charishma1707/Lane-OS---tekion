'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import type { Role } from '@/types';
import { homePathFor, useAuthStore } from '@/store/auth';

/** Who may open each area. Admins can also open the developer view. */
const ROLES_OF = { customer: ['CUSTOMER'], technician: ['TECHNICIAN'], admin: ['ADMIN'], developer: ['DEVELOPER', 'ADMIN'] } as const satisfies Record<string, readonly Role[]>;

/** Redirects to /login when signed out, and to the person's own home when the role does not match this area. */
export function useAuthGuard(area: keyof typeof ROLES_OF) {
  const router = useRouter();
  const { user, hydrated } = useAuthStore();
  const roleMatches = !!user && (ROLES_OF[area] as readonly Role[]).includes(user.role);

  useEffect(() => {
    if (!hydrated) return;
    if (!user) router.replace('/login');
    else if (!roleMatches) router.replace(homePathFor(user.role));
  }, [hydrated, user, roleMatches, router]);

  return { user, ready: hydrated && roleMatches };
}
