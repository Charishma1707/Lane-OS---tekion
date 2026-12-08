'use client';

import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useT } from '@/lib/i18n/I18nProvider';
import { followUpService, type FollowUpStatus } from '@/services/followUps';

/** The check-in on a finished visit: one tap when all is well, a few words when it is not. */
export function FollowUpCheck({ appointmentId, service, status, onAnswered }: {
  appointmentId: string; service: string; status: FollowUpStatus; onAnswered?: () => void;
}) {
  const t = useT();
  const [wrong, setWrong] = useState(false);
  const [problem, setProblem] = useState('');
  const [sent, setSent] = useState<FollowUpStatus | null>(null);
  const answer = useMutation({
    mutationFn: (input: { fine: boolean; problem?: string }) => followUpService.answer(appointmentId, input),
    onSuccess: (saved) => { setSent(saved.status); onAnswered?.(); },
    onError: (error: Error) => toast.error(error.message),
  });
  const now = sent ?? status;
  if (now !== 'ASKED') {
    return <p className="rounded-xl border bg-card p-4 text-sm font-medium">{t(now === 'FINE' ? 'followUp.thanksFine' : 'followUp.thanksProblem')}</p>;
  }

  return (
    <section className="space-y-3 rounded-xl border-2 border-amber bg-card p-5">
      <div>
        <h2 className="text-xl font-semibold">{t('followUp.title')}</h2>
        <p className="text-sm text-muted-foreground">{t('followUp.hint', { service })}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => answer.mutate({ fine: true })} disabled={answer.isPending}>{t('followUp.fine')}</Button>
        <Button variant="outline" aria-expanded={wrong} onClick={() => setWrong(true)} disabled={answer.isPending}>{t('followUp.problem')}</Button>
      </div>
      {wrong && (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); answer.mutate({ fine: false, problem: problem.trim() }); }}>
          <Label htmlFor="follow-up-problem">{t('followUp.describe')}</Label>
          <Textarea id="follow-up-problem" rows={3} maxLength={1000} value={problem} onChange={(e) => setProblem(e.target.value)} />
          <Button type="submit" disabled={problem.trim().length < 5 || answer.isPending}>{t('followUp.send')}</Button>
        </form>
      )}
    </section>
  );
}
