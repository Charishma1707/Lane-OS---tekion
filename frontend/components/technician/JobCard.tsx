'use client';

import { ArrowRight, Clock } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { useT } from '@/lib/i18n/I18nProvider';
import { cn } from '@/lib/utils';
import type { JobSummary } from '@/services/technician';
import { formatDayTime, formatTime, percent } from '@/utils/format';

const TONE = { LOW: 'bg-ok/12 text-ok', MEDIUM: 'bg-amber/20 text-[#7a5600]', HIGH: 'bg-destructive/10 text-destructive' } as const;

export function JobCard({ job, showDay = false }: { job: JobSummary; showDay?: boolean }) {
  const t = useT();
  return (
    <Link href={`/technician/jobs/${job.id}`} className="lift group block rounded-2xl border bg-card p-4 focus-visible:outline-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium">{job.serviceType}</p>
          <p className="text-sm text-muted-foreground">{job.vehicle.label} · <span className="num">{job.vehicle.registrationNo}</span></p>
        </div>
        {job.workState && job.workState !== 'SCHEDULED' && job.status !== 'CANCELLED'
          ? <Badge className="bg-amber/20 text-foreground">{t(`review.badge.${job.workState}`)}</Badge>
          : job.stage && <Badge variant="secondary">{t(`track.${job.stage}`)}</Badge>}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">{job.customerName}</p>
      {job.fault && <p className="mt-1 text-sm">{job.fault}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1"><Clock className="size-3.5" aria-hidden />{showDay ? formatDayTime(job.slotStart) : `${formatTime(job.slotStart)} – ${formatTime(job.slotEnd)}`}</span>
        {job.bay && <span>{job.bay}</span>}
        {job.severity && <span className={cn('rounded-full px-2 py-0.5 font-medium', TONE[job.severity])}>{t('tech.severity')}: {t(`tech.SEVERITY.${job.severity}`)}</span>}
        {job.confidence != null && <span>{t('tech.confidence')} {percent(job.confidence)}</span>}
        <ArrowRight className="ml-auto size-4 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
      </div>
    </Link>
  );
}
