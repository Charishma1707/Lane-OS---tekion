'use client';

import Link from 'next/link';
import { RateVisit } from '@/components/customer/RateVisit';
import { useT } from '@/lib/i18n/I18nProvider';
import type { TechnicianService, TechnicianVisit } from '@/services/technicians';
import { formatDay, formatDuration, formatInr } from '@/utils/format';

/** The customer's own finished visits with this technician, each with the rating they gave or a box to give one. */
export function MyVisits({ name, visits, onRated }: { name: string; visits: TechnicianVisit[]; onRated?: () => void }) {
  const t = useT();
  return (
    <section className="rounded-xl border bg-card p-5" aria-labelledby="my-visits">
      <h2 id="my-visits" className="mb-3 text-xl font-semibold">{t('techs.myVisits', { name })}</h2>
      {visits.length === 0 && <p className="text-sm text-muted-foreground">{t('techs.noVisits', { name })}</p>}
      <ul className="space-y-4">
        {visits.map((visit) => (
          <li key={visit.appointmentId} className="space-y-1 border-t pt-4 text-sm first:border-0 first:pt-0">
            <p className="flex flex-wrap justify-between gap-2 font-medium">
              <Link href={`/portal/appointments/${visit.appointmentId}`} className="text-primary underline underline-offset-4">{visit.service}</Link>
              {visit.totalInr !== null && <span>{t('techs.paid', { amount: formatInr(visit.totalInr) })}</span>}
            </p>
            <p className="text-muted-foreground">{formatDay(visit.date)}, {visit.vehicle}</p>
            {visit.rating ? (
              <>
                <p>{t('techs.yourRating', { n: String(visit.rating.stars) })}</p>
                {visit.rating.comment && <p>{visit.rating.comment}</p>}
              </>
            ) : <RateVisit appointmentId={visit.appointmentId} rating={null} onRated={onRated} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function TechnicianServices({ name, services }: { name: string; services: TechnicianService[] }) {
  const t = useT();
  return (
    <section className="rounded-xl border bg-card p-5" aria-labelledby="can-do">
      <h2 id="can-do" className="mb-3 text-xl font-semibold">{t('techs.services', { name })}</h2>
      {services.length === 0 && <p className="text-sm text-muted-foreground">{t('techs.noServices')}</p>}
      <ul className="grid gap-4 sm:grid-cols-2">
        {services.map((service) => (
          <li key={service.id} className="border-t pt-3 text-sm">
            <p className="font-medium">{service.name}</p>
            <p className="text-muted-foreground">{service.description}</p>
            <p>{t('techs.serviceFrom', { price: formatInr(service.priceFromInr) })}, {formatDuration(service.durationMin)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
