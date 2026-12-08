'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ApiError } from '@/lib/api';
import { useT } from '@/lib/i18n/I18nProvider';
import { technicianService, type JobDetail } from '@/services/technician';

/** At the end of the job the technician says what the problem really was. It measures the AI and builds the car's history. */
export function OutcomeForm({ id, predicted, options, outcome }: { id: string; predicted: string | null; options: string[]; outcome: JobDetail['outcome'] }) {
  const t = useT();
  const client = useQueryClient();
  const [fault, setFault] = useState(predicted ?? options[0] ?? '');
  const [other, setOther] = useState('');
  const [note, setNote] = useState('');
  const actual = fault === '__other' ? other.trim() : fault;
  const save = useMutation({
    mutationFn: () => technicianService.recordOutcome(id, actual, note.trim() || undefined),
    onSuccess: () => { toast.success(t('tech.outcome.saved')); client.invalidateQueries({ queryKey: ['tech-job', id] }); },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : String(e)),
  });

  if (outcome) {
    return (
      <p className="text-sm" role="status">
        {t('tech.outcome.recorded', { fault: outcome.actualFault ?? '' })}{' '}
        <span className="font-medium">{outcome.correct === true ? t('tech.outcome.right') : outcome.correct === false ? t('tech.outcome.different', { fault: outcome.predictedFault ?? '' }) : ''}</span>
      </p>
    );
  }
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <div>
        <Label htmlFor="actual-fault">{t('tech.outcome.question')}</Label>
        <select id="actual-fault" value={fault} onChange={(e) => setFault(e.target.value)} className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm">
          {options.map((o) => <option key={o} value={o}>{o}{o === predicted ? ` (${t('tech.outcome.aiGuess')})` : ''}</option>)}
          <option value="__other">{t('tech.outcome.other')}</option>
        </select>
      </div>
      {fault === '__other' && <div><Label htmlFor="other-fault">{t('tech.outcome.otherLabel')}</Label><input id="other-fault" value={other} onChange={(e) => setOther(e.target.value)} className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm" /></div>}
      <div><Label htmlFor="outcome-note">{t('tech.outcome.note')}</Label><Textarea id="outcome-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></div>
      <Button type="submit" disabled={save.isPending || actual.length < 2}>{t('tech.outcome.submit')}</Button>
    </form>
  );
}
