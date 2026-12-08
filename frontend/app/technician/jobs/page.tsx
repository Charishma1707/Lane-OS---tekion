'use client';

import { useState } from 'react';
import { EmptyState, PageHeader } from '@/components/shared/PageHeader';
import { JobCard } from '@/components/technician/JobCard';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { useT } from '@/lib/i18n/I18nProvider';
import { technicianService, type JobScope } from '@/services/technician';

const SCOPES: JobScope[] = ['today', 'upcoming', 'pending', 'queue', 'all'];

export default function JobsPage() {
  const t = useT();
  const [scope, setScope] = useState<JobScope>('today');
  const jobs = useLiveQuery(['tech-jobs', scope], () => technicianService.jobs(scope));
  return (
    <>
      <PageHeader title={t('tech.jobs')} />
      <Tabs value={scope} onValueChange={(v) => setScope(v as JobScope)}>
        <TabsList>{SCOPES.map((s) => <TabsTrigger key={s} value={s}>{t(`tech.${s === 'all' ? 'scope.all' : s}`)}</TabsTrigger>)}</TabsList>
      </Tabs>
      <div className="mt-4 grid gap-3 md:grid-cols-2">{jobs.data?.map((j) => <JobCard key={j.id} job={j} showDay />)}</div>
      {jobs.data?.length === 0 && <EmptyState title={t('tech.noJobs')} hint={t('tech.noJobsHint')} />}
    </>
  );
}
