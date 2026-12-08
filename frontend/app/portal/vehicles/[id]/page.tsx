'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { use, useState } from 'react';
import { DocumentLibrary } from '@/components/customer/DocumentLibrary';
import { DueSoonCard } from '@/components/customer/DueSoonCard';
import { useT } from '@/lib/i18n/I18nProvider';
import { cn } from '@/lib/utils';
import { EmptyState, PageHeader } from '@/components/shared/PageHeader';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { customerService } from '@/services/customer';
import type { AppointmentStatus } from '@/types';
import { formatDay, formatInr } from '@/utils/format';

export default function VehiclePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useT();
  const [tab, setTab] = useState<'overview' | 'documents' | 'history'>('overview');
  const vehicle = useQuery({ queryKey: ['vehicle', id], queryFn: () => customerService.vehicle(id) });
  const history = useQuery({ queryKey: ['vehicle-history', id], queryFn: () => customerService.vehicleHistory(id) });

  if (vehicle.isLoading) return <Skeleton className="h-40 w-full" />;
  if (!vehicle.data) return <EmptyState title={t('vehicle.notFound')} />;
  const v = vehicle.data;

  return (
    <>
      <PageHeader
        title={`${v.make} ${v.model}`}
        description={`${v.registrationNo}, ${v.year}, ${v.odometerKm.toLocaleString('en-IN')} km`}
        actions={<Button asChild><Link href="/portal/complaint/new">{t('vehicle.report')}</Link></Button>}
      />

      <div role="tablist" className="mb-8 flex gap-1 border-b">
        {(['overview', 'documents', 'history'] as const).map((key) => (
          <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
            className={cn('-mb-px border-b-2 px-4 py-2.5 text-sm font-medium transition-colors', tab === key ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
            {t(`vehicle.tab.${key}`)}
          </button>
        ))}
      </div>

      {tab === 'overview' && <div className="mb-6"><DueSoonCard vehicleId={id} /></div>}

      {tab === 'overview' && (
        <dl className="mb-10 grid gap-x-8 gap-y-5 rounded-2xl border bg-card p-6 sm:grid-cols-2 lg:grid-cols-3">
          {([
            [t('vehicle.registration'), v.registrationNo], ['VIN', v.vin.startsWith('PENDING') ? t('vehicle.notRecorded') : v.vin], [t('vehicle.make'), v.make], [t('vehicle.model'), v.model],
            [t('vehicle.variant'), v.variant], [t('vehicle.year'), String(v.year)], [t('vehicle.fuel'), v.fuelType && t(`vehicle.fuel.${v.fuelType}`)],
            [t('vehicle.transmission'), v.transmission && t(`vehicle.trans.${v.transmission}`)], [t('vehicle.mileage'), `${v.odometerKm.toLocaleString('en-IN')} km`],
            [t('vehicle.insuranceProvider'), v.insuranceProvider], [t('vehicle.insuranceExpires'), v.insuranceExpires && new Date(v.insuranceExpires).toLocaleDateString()],
            [t('vehicle.warrantyExpires'), v.warrantyExpires && new Date(v.warrantyExpires).toLocaleDateString()],
          ] as [string, string | null | undefined][]).map(([label, value]) => (
            <div key={label}><dt className="text-xs uppercase tracking-wider text-muted-foreground">{label}</dt><dd className="mt-1 font-medium">{value || <span className="font-normal text-muted-foreground">{t('vehicle.notRecorded')}</span>}</dd></div>
          ))}
        </dl>
      )}

      {tab === 'documents' && <DocumentLibrary vehicleId={id} />}

      {tab === 'history' && (
      <div className="grid gap-8 lg:grid-cols-2">
        <section aria-labelledby="visits">
          <h2 id="visits" className="mb-3 text-xl font-semibold">{t('vehicle.visits')}</h2>
          {history.data?.appointments.length === 0 && <EmptyState title={t('vehicle.noVisits')} />}
          <ul className="divide-y rounded-lg border bg-card">
            {history.data?.appointments.map((a) => (
              <li key={a.id}>
                <Link href={`/portal/appointments/${a.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/50">
                  <span>
                    <span className="block text-sm font-medium">{a.serviceType}</span>
                    <span className="text-xs text-muted-foreground">{formatDay(a.slotStart)}</span>
                  </span>
                  <span className="flex items-center gap-3">
                    {a.invoice && <span className="num text-sm">{formatInr(a.invoice.totalInr)}</span>}
                    <StatusBadge status={a.status as AppointmentStatus} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="past">
          <h2 id="past" className="mb-3 text-xl font-semibold">{t('vehicle.earlier')}</h2>
          {history.data?.repairs.length === 0 && <EmptyState title={t('vehicle.noRepairs')} />}
          <ul className="divide-y rounded-lg border bg-card">
            {history.data?.repairs.map((r) => (
              <li key={r.id} className="px-4 py-3">
                <div className="flex justify-between gap-3">
                  <p className="text-sm font-medium">{r.fault}</p>
                  {!r.fromCustomer && <p className="num text-sm">{formatInr(r.costInr)}</p>}
                </div>
                <p className="mt-0.5 text-sm text-muted-foreground">{r.fromCustomer ? t('vehicle.fromYou') : r.summary}</p>
                <p className="mt-1 text-xs text-muted-foreground">{formatDay(r.performedAt)}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
      )}
    </>
  );
}
