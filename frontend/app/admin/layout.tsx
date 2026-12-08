'use client';

import { DealerShell } from '@/components/layout/DealerShell';
import { BrandLoader } from '@/components/shared/BrandLoader';
import { useAuthGuard } from '@/hooks/useAuthGuard';

export default function DealerLayout({ children }: { children: React.ReactNode }) {
  const { ready } = useAuthGuard('admin');
  if (!ready) return <BrandLoader />;
  return <DealerShell>{children}</DealerShell>;
}
