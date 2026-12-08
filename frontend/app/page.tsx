'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Landing } from '@/components/landing/Landing';
import { homePathFor, useAuthStore } from '@/store/auth';

/** Visitors see the public landing page; signed-in people go straight to their portal. */
export default function Home() {
  const router = useRouter();
  const { user, hydrated } = useAuthStore();

  useEffect(() => {
    if (hydrated && user) router.replace(homePathFor(user.role));
  }, [hydrated, user, router]);

  if (!hydrated || user) return <div className="grid min-h-screen place-items-center text-sm text-muted-foreground">Loading LaneOS…</div>;
  return <Landing />;
}
