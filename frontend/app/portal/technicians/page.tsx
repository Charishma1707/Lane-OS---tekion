'use client';

import { useQuery } from '@tanstack/react-query';
import { TechnicianCard } from '@/components/customer/TechnicianCard';
import { EmptyState, PageHeader } from '@/components/shared/PageHeader';
import { Skeleton } from '@/components/ui/skeleton';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { technicianDirectory } from '@/services/technicians';

export default function TechniciansPage() {
  const { t, lang } = useI18n();
  const query = useQuery({ queryKey: ['technicians', lang], queryFn: () => technicianDirectory.list(lang) });

  return (
    <>
      <PageHeader title={t('techs.title')} description={t('techs.subtitle')} />
      {query.isLoading && <Skeleton className="h-72 w-full" />}
      {query.error && <p role="alert" className="text-sm text-destructive">{(query.error as Error).message}</p>}
      {query.data?.length === 0 && <EmptyState title={t('techs.empty')} />}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {query.data?.map((technician) => <TechnicianCard key={technician.id} technician={technician} />)}
      </div>
    </>
  );
}
