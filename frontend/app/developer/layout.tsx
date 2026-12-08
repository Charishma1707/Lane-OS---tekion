'use client';

import Link from 'next/link';
import { UserMenu } from '@/components/layout/UserMenu';
import { Wordmark } from '@/components/layout/Wordmark';
import { BrandLoader } from '@/components/shared/BrandLoader';
import { useAuthGuard } from '@/hooks/useAuthGuard';

export default function DeveloperLayout({ children }: { children: React.ReactNode }) {
  const { user, ready } = useAuthGuard('developer');
  if (!ready) return <BrandLoader />;
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b bg-background/80 px-4 py-3 backdrop-blur-xl sm:px-6">
        <Wordmark href="/developer" />
        <span className="rounded-full bg-sky-brand/25 px-2.5 py-0.5 text-xs font-medium">Developer</span>
        <div className="ml-auto flex items-center gap-3">
          {user?.role === 'ADMIN' && <Link href="/admin" className="text-sm text-primary underline underline-offset-4">Back to admin</Link>}
          <UserMenu />
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
