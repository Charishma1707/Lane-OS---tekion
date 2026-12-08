'use client';

import { TechnicianShell } from '@/components/layout/TechnicianShell';
import { BrandLoader } from '@/components/shared/BrandLoader';
import { useAuthGuard } from '@/hooks/useAuthGuard';

export default function TechnicianLayout({ children }: { children: React.ReactNode }) {
  const { ready } = useAuthGuard('technician');
  if (!ready) return <BrandLoader />;
  return <TechnicianShell>{children}</TechnicianShell>;
}
