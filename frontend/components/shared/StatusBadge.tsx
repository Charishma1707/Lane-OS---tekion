'use client';

import { AlertTriangle, CheckCircle2, CircleDashed, Hammer, Clock, XCircle } from 'lucide-react';
import { useT } from '@/lib/i18n/I18nProvider';
import { cn } from '@/lib/utils';
import type { AppointmentStatus, WorkState } from '@/types';

const STYLES: Record<AppointmentStatus, { className: string; icon: typeof Clock }> = {
  PENDING: { className: 'bg-muted text-muted-foreground', icon: CircleDashed },
  CONFIRMED: { className: 'bg-primary/10 text-primary', icon: Clock },
  IN_PROGRESS: { className: 'bg-signal/15 text-[#b4440a] dark:text-signal', icon: Hammer },
  COMPLETED: { className: 'bg-ok/12 text-ok', icon: CheckCircle2 },
  CANCELLED: { className: 'bg-muted text-muted-foreground line-through', icon: XCircle },
  DELAYED: { className: 'bg-amber/20 text-[#7a5600] dark:text-amber', icon: AlertTriangle },
};

export function StatusBadge({ status, workState, className }: { status: AppointmentStatus; workState?: WorkState | null; className?: string }) {
  const t = useT();
  // While the visit is not confirmed, say what it is waiting for.
  const waiting = workState && workState !== 'SCHEDULED' && status !== 'CANCELLED' && status !== 'COMPLETED';
  const { label, className: tone, icon: Icon } = waiting ? { label: t(`review.badge.${workState}`), className: 'bg-amber/20 text-foreground', icon: Clock } : { label: t(`status.${status}`), ...STYLES[status] };
  return (
    <span key={label} className={cn('pop inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium', tone, className)}>
      <Icon className="size-3" aria-hidden />
      {label}
    </span>
  );
}
