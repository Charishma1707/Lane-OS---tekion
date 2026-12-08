'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { useT } from '@/lib/i18n/I18nProvider';
import { cn } from '@/lib/utils';
import { customerService } from '@/services/customer';
import { technicianDirectory, type FreeDay } from '@/services/technicians';
import type { PickedService } from '@/services/visitServices';
import { ServicePicker } from './ServicePicker';
import { formatDay, formatMinuteOfDay } from '@/utils/format';

const clock = (time: string) => { const [h, m] = time.split(':').map(Number); return formatMinuteOfDay(h * 60 + m); };
const noon = (date: string) => `${date}T12:00:00+05:30`;

/** Pick one of the technician's free times and say what is wrong. No price is shown: they check the car first. */
export function CheckupBooking({ technicianId, name, days }: { technicianId: string; name: string; days: FreeDay[] }) {
  const t = useT();
  const router = useRouter();
  const client = useQueryClient();
  const vehicles = useLiveQuery(['vehicles'], customerService.vehicles, false);
  const open = days.filter((d) => d.times.length);
  const [pickedDay, setDay] = useState('');
  const [time, setTime] = useState('');
  const [car, setCar] = useState('');
  const [problem, setProblem] = useState('');
  const [extras, setExtras] = useState<PickedService[]>([]);
  const day = open.find((d) => d.date === pickedDay) ?? open[0];
  const vehicleId = car || vehicles.data?.[0]?.id || '';
  const free = Boolean(time && day?.times.includes(time));

  const book = useMutation({
    mutationFn: () => technicianDirectory.checkup(technicianId, {
      vehicleId, date: day!.date, time, problem: problem.trim(), ...(extras.length ? { extraServices: extras } : {}),
    }),
    onSuccess: ({ appointmentId }) => { toast.success(t('techs.booked')); router.push(`/portal/appointments/${appointmentId}`); },
    onError: (error: Error) => { toast.error(error.message); setTime(''); client.invalidateQueries({ queryKey: ['technician', technicianId] }); },
  });

  if (vehicles.data?.length === 0) return <Button asChild><Link href="/portal/vehicles">{t('techs.addCar')}</Link></Button>;
  if (!day) return <p className="text-sm text-muted-foreground">{t('techs.noFree')}</p>;

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); book.mutate(); }} aria-label={t('techs.book', { name })}>
      <p className="text-sm text-muted-foreground">{t('techs.pickTimeHint')}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('techs.day')}>
        {open.map((d) => (
          <button key={d.date} type="button" aria-pressed={d.date === day.date} onClick={() => { setDay(d.date); setTime(''); }}
            className={cn('rounded-md border px-3 py-1.5 text-sm', d.date === day.date ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted')}>{formatDay(noon(d.date))}</button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('techs.time')}>
        {day.times.map((slot) => (
          <button key={slot} type="button" aria-pressed={slot === time} onClick={() => setTime(slot)}
            className={cn('num rounded-full border px-3 py-1 text-sm', slot === time ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted')}>{clock(slot)}</button>
        ))}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="checkup-car">{t('techs.car')}</Label>
        <select id="checkup-car" className="h-9 w-full rounded-md border bg-card px-3 text-sm" value={vehicleId} onChange={(e) => setCar(e.target.value)}>
          {vehicles.data?.map((v) => <option key={v.id} value={v.id}>{v.make} {v.model}, {v.registrationNo}</option>)}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="checkup-problem">{t('techs.problem')}</Label>
        <Textarea id="checkup-problem" rows={3} maxLength={1000} placeholder={t('techs.problemPlaceholder')} value={problem} onChange={(e) => setProblem(e.target.value)} />
      </div>
      {vehicleId && (
        <div>
          <h3 className="mb-2 text-sm font-semibold">{t('pick.addTitle')}</h3>
          <ServicePicker key={vehicleId} vehicleId={vehicleId} value={extras} onChange={setExtras} compact />
        </div>
      )}
      <Button type="submit" disabled={book.isPending || !free || !vehicleId || problem.trim().length < 5}>{book.isPending ? t('techs.booking') : t('techs.confirm')}</Button>
      {!free && <p className="text-sm text-muted-foreground">{t('techs.chooseTime')}</p>}
    </form>
  );
}
