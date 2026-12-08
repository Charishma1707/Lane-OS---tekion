'use client';

import { CustomerShell } from '@/components/layout/CustomerShell';
import { BrandLoader } from '@/components/shared/BrandLoader';
import { useAuthGuard } from '@/hooks/useAuthGuard';

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  const { ready } = useAuthGuard('customer');
  if (!ready) return <BrandLoader />;
  return <CustomerShell>{children}</CustomerShell>;
}
