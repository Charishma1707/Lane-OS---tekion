'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { visitServices, type VisitServiceRow } from '@/services/visitServices';
import { formatDuration, formatInr } from '@/utils/format';

type Role = 'CUSTOMER' | 'ADMIN' | 'TECHNICIAN';
const fail = (error: Error) => toast.error(error.message);

/** The badge is worded for whoever reads it: "added by you" to the customer is "chosen by the customer" to staff. */
function badgeKey(row: VisitServiceRow, role: Role) {
  const staff = role === 'CUSTOMER' ? '' : '.staff';
  if (row.approval === 'PENDING') return `visit.state.PENDING${staff}`;
  if (row.approval) return `visit.state.${row.approval}`;
  return row.origin === 'CUSTOMER_ADDED' ? `visit.origin.CUSTOMER_ADDED${staff}` : `visit.origin.${row.origin}`;
}

/**
 * The services in a visit. The technician (or the desk) can add one the car needs; the customer accepts or
 * declines each one, and only accepted services change the time and the bill.
 */
export function VisitServices({ appointmentId, role, open, onChanged }: { appointmentId: string; role: Role; open: boolean; onChanged?: () => void }) {
  const { t, lang } = useI18n();
  const client = useQueryClient();
  const query = useLiveQuery(['visit-services', appointmentId, lang], () => visitServices.list(appointmentId, lang));
  const rows = query.data ?? [];
  const onDone = () => { client.invalidateQueries({ queryKey: ['visit-services', appointmentId] }); onChanged?.(); };
  const canAdd = open && role !== 'CUSTOMER';
  // A visit with just its one booked service needs no list of its own.
  if (rows.length <= 1 && !canAdd) return null;
  const waiting = rows.some((r) => r.approval === 'PENDING');
  const total = rows.filter((r) => r.counted).reduce((sum, r) => sum + r.priceInr, 0);

  return (
    <section className={`rounded-xl border bg-card p-5 ${waiting ? 'border-2 border-amber' : ''}`} aria-labelledby="visit-services-title">
      <h2 id="visit-services-title" className="text-xl font-semibold">{t('visit.title')}</h2>
      {role === 'CUSTOMER' && waiting && <p className="text-sm text-muted-foreground">{t('visit.hint')}</p>}
      {rows.length > 1 && (
        <>
          <ul className="mt-2 divide-y">
            {rows.map((row) => <Line key={row.id} appointmentId={appointmentId} row={row} role={role} open={open} onDone={onDone} />)}
          </ul>
          <p className="num mt-2 border-t pt-2 text-sm font-medium">{t('visit.total', { price: formatInr(total) })}</p>
        </>
      )}
      {canAdd && <AddService appointmentId={appointmentId} taken={rows.filter((r) => r.approval !== 'DECLINED').map((r) => r.serviceTypeId)} onDone={onDone} />}
    </section>
  );
}

function Line({ appointmentId, row, role, open, onDone }: { appointmentId: string; row: VisitServiceRow; role: Role; open: boolean; onDone: () => void }) {
  const { t } = useI18n();
  const answer = useMutation({
    mutationFn: (approve: boolean) => visitServices.answer(appointmentId, row.id, approve),
    onSuccess: () => { toast.success(t('visit.saved')); onDone(); },
    onError: fail,
  });
  const askable = open && row.approval === 'PENDING' && (role === 'CUSTOMER' || role === 'ADMIN');

  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="font-medium">{row.name}</p>
        <Badge variant={row.approval === 'PENDING' ? 'default' : 'outline'}>{t(badgeKey(row, role))}</Badge>
      </div>
      {row.reason && <p className="text-sm">{row.reason}</p>}
      <p className="num text-sm text-muted-foreground">{formatInr(row.priceInr)}, {formatDuration(row.durationMin)}</p>
      {askable && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => answer.mutate(true)} disabled={answer.isPending}>{t(role === 'ADMIN' ? 'visit.agreed' : 'visit.accept')}</Button>
          <Button variant="outline" onClick={() => answer.mutate(false)} disabled={answer.isPending}>{t('visit.decline')}</Button>
        </div>
      )}
    </li>
  );
}

/** The technician picks a service from the list and says why the car needs it. */
function AddService({ appointmentId, taken, onDone }: { appointmentId: string; taken: (string | null)[]; onDone: () => void }) {
  const { t, lang } = useI18n();
  const [adding, setAdding] = useState(false);
  const [serviceTypeId, setService] = useState('');
  const [reason, setReason] = useState('');
  const catalogue = useQuery({ queryKey: ['visit-services', 'options', '', '', lang], queryFn: () => visitServices.options({ lang }), enabled: adding });
  const add = useMutation({
    mutationFn: () => visitServices.add(appointmentId, { serviceTypeId, reason: reason.trim() }),
    onSuccess: () => { toast.success(t('visit.added')); setAdding(false); setService(''); setReason(''); onDone(); },
    onError: fail,
  });

  if (!adding) return <Button variant="outline" className="mt-3" onClick={() => setAdding(true)}><Plus className="size-4" aria-hidden />{t('visit.add')}</Button>;
  return (
    <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
      <div className="space-y-1.5">
        <Label htmlFor={`add-service-${appointmentId}`}>{t('visit.which')}</Label>
        <select id={`add-service-${appointmentId}`} className="h-9 w-full rounded-md border bg-card px-3 text-sm" value={serviceTypeId} onChange={(e) => setService(e.target.value)}>
          <option value="">{t('visit.choose')}</option>
          {catalogue.data?.services.filter((s) => !taken.includes(s.id)).map((s) => <option key={s.id} value={s.id}>{s.name} ({formatInr(s.priceFromInr)}, {formatDuration(s.durationMin)})</option>)}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`add-reason-${appointmentId}`}>{t('visit.why')}</Label>
        <Textarea id={`add-reason-${appointmentId}`} rows={2} maxLength={500} placeholder={t('visit.whyPlaceholder')} value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={add.isPending || !serviceTypeId || reason.trim().length < 5}>{t('visit.ask')}</Button>
        <Button type="button" variant="ghost" onClick={() => setAdding(false)}>{t('visit.cancel')}</Button>
      </div>
    </form>
  );
}
