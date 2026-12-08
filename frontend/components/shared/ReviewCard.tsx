'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useT } from '@/lib/i18n/I18nProvider';
import type { ReviewOptions, ReviewRequest, ReviewResult, Severity } from '@/services/review';
import { formatInr } from '@/utils/format';

const SELECT = 'h-9 w-full rounded-md border bg-background px-3 text-sm';
type Form = { fault: string; parts: { partId: string; quantity: number }[]; minutes: number; severity: Severity; note: string };

/** Check a booking before it is promised: approve it as it is, or correct the fault, parts, time and priority. */
export function ReviewCard({ jobId, load, submit, onDone }: {
  jobId: string; load: (id: string) => Promise<ReviewOptions>; submit: (id: string, input: ReviewRequest) => Promise<ReviewResult>; onDone: () => void;
}) {
  const t = useT();
  const options = useQuery({ queryKey: ['review', jobId], queryFn: () => load(jobId) });
  const [form, setForm] = useState<Form | null>(null);
  const send = useMutation({
    mutationFn: (input: ReviewRequest) => submit(jobId, input),
    onSuccess: (result) => { toast.success(t(`review.done.${result.workState}`)); setForm(null); onDone(); },
    onError: (error: Error) => toast.error(error.message),
  });

  const data = options.data;
  if (options.error) return <p role="alert" className="text-sm text-destructive">{(options.error as Error).message}</p>;
  if (!data) return null;
  const { current } = data;
  const partName = (id: string) => data.parts.find((p) => p.id === id)?.name ?? id;
  const change = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, ...patch } : f));
  const faults = data.faults.some((f) => f.fault === current.fault) ? data.faults : [{ fault: current.fault, serviceType: current.fault, minutes: current.minutes }, ...data.faults];

  return (
    <section className="space-y-4 rounded-lg border-2 border-amber bg-card p-4" aria-label={t('review.title')}>
      <div>
        <h2 className="text-lg font-semibold">{t('review.title')}</h2>
        <p className="text-sm text-muted-foreground">{t('review.hint')}</p>
      </div>

      {!form ? (
        <>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div><dt className="text-muted-foreground">{t('review.fault')}</dt><dd className="font-medium">{current.fault}</dd></div>
            <div><dt className="text-muted-foreground">{t('review.parts')}</dt><dd className="font-medium">{current.parts.map((p) => `${p.quantity} × ${p.name}`).join(', ') || t('review.noParts')}</dd></div>
            <div><dt className="text-muted-foreground">{t('review.minutes')}</dt><dd className="num font-medium">{current.minutes}</dd></div>
            <div><dt className="text-muted-foreground">{t('review.priority')}</dt><dd className="font-medium">{t(`tech.SEVERITY.${current.severity}`)}</dd></div>
            <div><dt className="text-muted-foreground">{t('review.estimate')}</dt><dd className="num font-medium">{formatInr(current.costInr)}</dd></div>
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => send.mutate({})} disabled={send.isPending}>{t('review.approve')}</Button>
            <Button variant="outline" onClick={() => setForm({ fault: current.fault, parts: current.parts.map(({ partId, quantity }) => ({ partId, quantity })), minutes: current.minutes, severity: current.severity, note: '' })}>{t('review.correct')}</Button>
          </div>
        </>
      ) : (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); send.mutate({ ...form, note: form.note.trim() || undefined }); }}>
          <div className="space-y-1.5">
            <Label htmlFor="review-fault">{t('review.fault')}</Label>
            <select id="review-fault" className={SELECT} value={form.fault}
              onChange={(e) => change({ fault: e.target.value, minutes: faults.find((f) => f.fault === e.target.value)?.minutes ?? form.minutes })}>
              {faults.map((f) => <option key={f.fault} value={f.fault}>{f.fault} ({f.serviceType})</option>)}
            </select>
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{t('review.parts')}</legend>
            {form.parts.length === 0 && <p className="text-sm text-muted-foreground">{t('review.noParts')}</p>}
            {form.parts.map((p) => (
              <div key={p.partId} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1">{partName(p.partId)}</span>
                <Input type="number" min={1} max={20} className="w-20" aria-label={t('review.quantity', { name: partName(p.partId) })} value={p.quantity}
                  onChange={(e) => change({ parts: form.parts.map((x) => (x.partId === p.partId ? { ...x, quantity: Number(e.target.value) } : x)) })} />
                <Button type="button" variant="outline" size="icon" aria-label={t('review.removePart', { name: partName(p.partId) })}
                  onClick={() => change({ parts: form.parts.filter((x) => x.partId !== p.partId) })}><X className="size-4" /></Button>
              </div>
            ))}
            <select aria-label={t('review.addPart')} className={SELECT} value=""
              onChange={(e) => { if (e.target.value) change({ parts: [...form.parts, { partId: e.target.value, quantity: 1 }] }); }}>
              <option value="">{t('review.addPart')}</option>
              {data.parts.filter((p) => !form.parts.some((x) => x.partId === p.id)).map((p) => <option key={p.id} value={p.id}>{p.name} ({formatInr(p.priceInr)})</option>)}
            </select>
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="review-minutes">{t('review.minutes')}</Label>
              <Input id="review-minutes" type="number" min={15} max={480} value={form.minutes} onChange={(e) => change({ minutes: Number(e.target.value) })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="review-priority">{t('review.priority')}</Label>
              <select id="review-priority" className={SELECT} value={form.severity} onChange={(e) => change({ severity: e.target.value as Severity })}>
                {(['LOW', 'MEDIUM', 'HIGH'] as const).map((s) => <option key={s} value={s}>{t(`tech.SEVERITY.${s}`)}</option>)}
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="review-note">{t('review.reason')}</Label>
            <Textarea id="review-note" rows={2} maxLength={400} value={form.note} onChange={(e) => change({ note: e.target.value })} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={send.isPending}>{t('review.save')}</Button>
            <Button type="button" variant="outline" onClick={() => setForm(null)}>{t('common.cancel')}</Button>
          </div>
        </form>
      )}
    </section>
  );
}
