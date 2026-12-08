'use client';

import { CarFront, Plus } from 'lucide-react';
import Link from 'next/link';
import { VehicleForm } from '@/components/customer/VehicleForm';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { useT } from '@/lib/i18n/I18nProvider';
import { customerService } from '@/services/customer';
import { formatMonthYear } from '@/utils/format';

export default function VehiclesPage() {
  const t = useT();
  const vehicles = useLiveQuery(['vehicles'], customerService.vehicles, false);
  const add = <Button><Plus className="size-4" aria-hidden />{t('vehicle.add')}</Button>;

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="text-3xl font-semibold tracking-tight">{t('vehicle.title')}</h1><p className="mt-1 text-muted-foreground">{t('vehicle.subtitle')}</p></div>
        <VehicleForm trigger={add} />
      </header>
      {vehicles.isLoading && <div className="grid gap-4 sm:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className="h-40 rounded-2xl" />)}</div>}
      {vehicles.data?.length === 0 && (
        <div className="rounded-2xl border border-dashed p-12 text-center">
          <CarFront className="mx-auto size-10 text-muted-foreground" aria-hidden />
          <p className="mt-4 text-lg font-medium">{t('vehicle.empty')}</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{t('vehicle.emptyHint')}</p>
          <div className="mt-5"><VehicleForm trigger={add} /></div>
        </div>
      )}
      <ul className="grid gap-4 sm:grid-cols-2">
        {vehicles.data?.map((v) => (
          <li key={v.id}>
            <Link href={`/portal/vehicles/${v.id}`} className="group block rounded-2xl border bg-card p-5 transition-all hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-lg">
              <div className="flex items-start justify-between gap-3">
                <div><p className="text-lg font-semibold">{v.make} {v.model} {v.variant}</p><p className="num mt-0.5 text-sm text-muted-foreground">{v.registrationNo} · {v.year}</p></div>
                <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary transition-transform group-hover:scale-110"><CarFront className="size-5" aria-hidden /></span>
              </div>
              <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
                <div><dt className="text-xs text-muted-foreground">{t('vehicle.mileage')}</dt><dd className="num font-medium">{v.odometerKm.toLocaleString('en-IN')} km</dd></div>
                <div><dt className="text-xs text-muted-foreground">{t('vehicle.warranty')}</dt><dd className="font-medium">{v.warrantyExpires ? formatMonthYear(v.warrantyExpires) : t('vehicle.notRecorded')}</dd></div>
                {v.fuelType && <div><dt className="text-xs text-muted-foreground">{t('vehicle.fuel')}</dt><dd className="font-medium">{t(`vehicle.fuel.${v.fuelType}`)}</dd></div>}
                {v.transmission && <div><dt className="text-xs text-muted-foreground">{t('vehicle.transmission')}</dt><dd className="font-medium">{t(`vehicle.trans.${v.transmission}`)}</dd></div>}
              </dl>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
