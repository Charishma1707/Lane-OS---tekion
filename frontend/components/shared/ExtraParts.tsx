'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Mic, Square } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import { fileUrl } from '@/lib/api';
import { useT } from '@/lib/i18n/I18nProvider';
import { extraPartService, type ExtraPartRow } from '@/services/extraParts';
import { formatInr } from '@/utils/format';

type Role = 'CUSTOMER' | 'ADMIN' | 'TECHNICIAN';
interface ItemProps { appointmentId: string; row: ExtraPartRow; role: Role; onDone: () => void }

const fail = (error: Error) => toast.error(error.message);

/** Parts found to be needed during a repair: why, how much, the technician's voice, and who has to answer. */
export function ExtraParts({ appointmentId, role, onChanged }: { appointmentId: string; role: Role; onChanged?: () => void }) {
  const t = useT();
  const client = useQueryClient();
  const query = useLiveQuery(['extra-parts', appointmentId], () => extraPartService.list(appointmentId));
  const rows = query.data ?? [];
  if (rows.length === 0) return null;
  const onDone = () => { client.invalidateQueries({ queryKey: ['extra-parts', appointmentId] }); onChanged?.(); };
  const open = rows.some((r) => r.approval === 'PENDING' || r.approval === 'DECLINED');

  return (
    <section className={`rounded-xl border bg-card p-5 ${open ? 'border-2 border-amber' : ''}`}>
      <h2 className="text-xl font-semibold">{t('extra.title')}</h2>
      {role === 'CUSTOMER' && open && <p className="text-sm text-muted-foreground">{t('extra.hint')}</p>}
      <ul className="mt-2 divide-y">
        {rows.map((row) => <Item key={row.id} appointmentId={appointmentId} row={row} role={role} onDone={onDone} />)}
      </ul>
    </section>
  );
}

function Item({ appointmentId, row, role, onDone }: ItemProps) {
  const t = useT();
  const [price, setPrice] = useState('');
  const answer = useMutation({
    mutationFn: (input: { approve: boolean; priceInr?: number }) => extraPartService.answer(appointmentId, row.id, input),
    onSuccess: () => { toast.success(t('extra.saved')); onDone(); },
    onError: fail,
  });
  const drop = useMutation({
    mutationFn: () => extraPartService.drop(appointmentId, row.id),
    onSuccess: () => { toast.success('Recorded. The customer and technician were told.'); onDone(); },
    onError: fail,
  });
  const unpriced = row.totalInr === null;
  const settled = row.approval === 'APPROVED' || row.approval === 'DROPPED';

  return (
    <li className="space-y-3 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="font-medium">{row.quantity} × {row.partName}</p>
        <Badge variant={row.approval === 'DECLINED' ? 'default' : 'outline'}>{t(`extra.state.${row.approval}`)}</Badge>
      </div>
      <p className="text-sm">{row.reason}</p>
      {unpriced
        ? <p className="text-sm text-muted-foreground">{t('extra.noPrice')}</p>
        : <p className="num text-sm text-muted-foreground">{t('extra.price', { price: formatInr(row.priceInr!), gst: formatInr(row.gstInr!), total: formatInr(row.totalInr!) })}</p>}
      {row.voiceUrl && (
        <div>
          <p className="mb-1 text-xs text-muted-foreground">{t('extra.listen', { name: row.technician ?? '' })}</p>
          <audio controls preload="none" src={fileUrl(row.voiceUrl)} className="w-full max-w-sm" />
        </div>
      )}

      {role === 'CUSTOMER' && row.approval === 'PENDING' && (
        <div className="flex flex-wrap gap-2">
          {!unpriced && <Button onClick={() => answer.mutate({ approve: true })} disabled={answer.isPending}>{t('extra.approve')}</Button>}
          <Button variant="outline" onClick={() => answer.mutate({ approve: false })} disabled={answer.isPending}>{t('extra.decline')}</Button>
        </div>
      )}

      {role === 'ADMIN' && !settled && (
        <div className="flex flex-wrap items-end gap-2">
          {unpriced && (
            <div className="space-y-1">
              <Label htmlFor={`price-${row.id}`}>Price of one, before GST (₹)</Label>
              <Input id={`price-${row.id}`} type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} />
            </div>
          )}
          <Button onClick={() => answer.mutate({ approve: true, ...(unpriced ? { priceInr: Number(price) } : {}) })} disabled={answer.isPending || (unpriced && price === '')}>Customer agreed</Button>
          <Button variant="outline" onClick={() => drop.mutate()} disabled={drop.isPending}>Continue without the part</Button>
        </div>
      )}

      {role === 'TECHNICIAN' && !settled && <Explain appointmentId={appointmentId} row={row} onDone={onDone} />}
    </li>
  );
}

/** The technician says why, in their own voice (up to 30 seconds). */
function Explain({ appointmentId, row, onDone }: Omit<ItemProps, 'role'>) {
  const t = useT();
  const voice = useVoiceRecorder();
  const send = useMutation({
    mutationFn: (audio: Blob) => extraPartService.voice(appointmentId, row.id, audio),
    onSuccess: () => { voice.reset(); toast.success(t('extra.voiceSaved')); onDone(); },
    onError: fail,
  });
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {voice.recording
          ? <Button variant="outline" onClick={voice.stop}><Square className="size-4" aria-hidden />{t('extra.stop', { n: voice.seconds })}</Button>
          : <Button variant="outline" onClick={voice.start}><Mic className="size-4" aria-hidden />{t(row.voiceUrl ? 'extra.recordAgain' : 'extra.record')}</Button>}
        {voice.blob && <Button onClick={() => send.mutate(voice.blob!)} disabled={send.isPending}>{t('extra.sendVoice')}</Button>}
      </div>
      {voice.error && <p role="alert" className="text-sm text-destructive">{voice.error}</p>}
    </div>
  );
}
