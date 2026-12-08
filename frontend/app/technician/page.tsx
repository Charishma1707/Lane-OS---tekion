'use client';

import Link from 'next/link';
import { EmptyState, PageHeader } from '@/components/shared/PageHeader';
import { JobCard } from '@/components/technician/JobCard';
import { Skeleton } from '@/components/ui/skeleton';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { useT } from '@/lib/i18n/I18nProvider';
import { technicianService, type JobSummary } from '@/services/technician';

function Section({ title, jobs, showDay }: { title: string; jobs: JobSummary[]; showDay?: boolean }) {
  const t = useT();
  return (
    <section className="mt-8">
      <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">{title}</h2>
        <Link href="/technician/jobs" className="text-sm text-primary hover:underline">{t('tech.viewAll')}</Link></div>
      {jobs.length === 0 ? <EmptyState title={t('tech.noJobs')} hint={t('tech.noJobsHint')} />
        : <div className="grid gap-3 md:grid-cols-2">{jobs.map((j) => <JobCard key={j.id} job={j} showDay={showDay} />)}</div>}
    </section>
  );
}

export default function TechnicianDashboard() {
  const t = useT();
  const { data, isLoading } = useLiveQuery(['tech-dashboard'], technicianService.dashboard);
  if (isLoading || !data) return <Skeleton className="h-64 w-full" />;
  const tiles = [['today', data.counts.today], ['done', data.counts.done], ['upcoming', data.counts.upcoming], ['pending', data.counts.pending], ['queue', data.counts.queue]] as const;
  return (
    <>
      <PageHeader title={t('tech.hello', { name: data.technician.name })} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {tiles.map(([key, n]) => (
          <div key={key} className="rounded-lg border bg-card p-4"><p className="num text-3xl font-semibold">{n}</p><p className="text-sm text-muted-foreground">{t(`tech.${key}`)}</p></div>
        ))}
      </div>
      <Section title={t('tech.todayJobs')} jobs={data.today} />
      <Section title={t('tech.pending')} jobs={data.pending} showDay />
      <Section title={t('tech.upcoming')} jobs={data.upcoming} showDay />
      <Section title={t('tech.queue')} jobs={data.queue} showDay />
    </>
  );
}
