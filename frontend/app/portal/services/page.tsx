'use client';

import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { ServicePicker } from '@/components/customer/ServicePicker';
import { PageHeader } from '@/components/shared/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { customerService } from '@/services/customer';
import { visitServices, type PickedService } from '@/services/visitServices';
import { todayIst } from '@/utils/format';

/** Every service the centre offers. Pick one or more and book straight away, without describing a problem first. */
export default function ServicesPage() {
  const { t } = useI18n();
  const router = useRouter();
  const vehicles = useLiveQuery(['vehicles'], customerService.vehicles, false);
  const [car, setCar] = useState('');
  const [picked, setPicked] = useState<PickedService[]>([]);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [note, setNote] = useState('');
  const vehicleId = car || vehicles.data?.[0]?.id || '';

  const book = useMutation({
    mutationFn: () => visitServices.book({
      vehicleId, services: picked, preferredDate: date || undefined, preferredTime: time || undefined, customerNote: note.trim() || undefined,
    }),
    onSuccess: ({ appointmentId }) => { toast.success(t('pick.booked')); router.push(`/portal/appointments/${appointmentId}`); },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <>
      <PageHeader title={t('pick.pageTitle')} description={t('pick.pageHint')} />
      {vehicles.data?.length === 0 ? (
        <Button asChild><Link href="/portal/vehicles">{t('techs.addCar')}</Link></Button>
      ) : (
        <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); book.mutate(); }}>
          <div className="max-w-md space-y-1.5">
            <Label htmlFor="services-car">{t('techs.car')}</Label>
            <select id="services-car" className="h-9 w-full rounded-md border bg-card px-3 text-sm" value={vehicleId} onChange={(e) => setCar(e.target.value)}>
              {vehicles.data?.map((v) => <option key={v.id} value={v.id}>{v.make} {v.model}, {v.registrationNo}</option>)}
            </select>
          </div>
          <section className="rounded-xl border bg-card p-5">
            {vehicleId && <ServicePicker key={vehicleId} vehicleId={vehicleId} value={picked} onChange={setPicked} />}
          </section>
          <section className="rounded-xl border bg-card p-5">
            <h2 className="text-lg font-semibold">{t('book.title')}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t('book.hint')}</p>
            <div className="mt-4 flex flex-wrap items-end gap-4">
              <div className="space-y-1.5"><Label htmlFor="services-date">{t('book.day')}</Label><Input id="services-date" type="date" min={todayIst()} value={date} onChange={(e) => setDate(e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="services-time">{t('book.notBefore')}</Label><Input id="services-time" type="time" min="09:00" max="17:00" value={time} onChange={(e) => setTime(e.target.value)} /></div>
              <div className="w-full space-y-1.5">
                <Label htmlFor="services-note">{t('book.noteLabel')}</Label>
                <Textarea id="services-note" rows={3} maxLength={1000} placeholder={t('book.notePlaceholder')} value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
              <Button type="submit" disabled={book.isPending || !vehicleId || picked.length === 0}>{book.isPending ? t('book.finding') : t('book.submit')}</Button>
            </div>
            {picked.length === 0 && <p className="mt-3 text-sm text-muted-foreground">{t('pick.chooseOne')}</p>}
            <p className="mt-3 text-sm text-muted-foreground">{t('pick.problemInstead')} <Link className="underline" href="/portal/complaint/new">{t('pick.problemLink')}</Link></p>
          </section>
        </form>
      )}
    </>
  );
}
