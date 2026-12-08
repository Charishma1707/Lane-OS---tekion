'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { dealerService } from '@/services/dealer';
import type { Approval } from '@/types';
import { formatDayTime, humanize, percent } from '@/utils/format';

const INVALIDATE = ['approvals', 'summary', 'bays', 'appointments', 'agent-runs', 'inventory'];

/** One decision waiting on a human: what the agents propose, why a human is needed, and the two buttons. */
export function ApprovalCard({ approval }: { approval: Approval }) {
  const client = useQueryClient();
  const decide = useMutation({
    mutationFn: (decision: 'APPROVED' | 'REJECTED') => dealerService.decide(approval.id, decision),
    onSuccess: (_, decision) => {
      INVALIDATE.forEach((key) => client.invalidateQueries({ queryKey: [key] }));
      const applies = approval.explanation?.applies ?? true;
      toast.success(decision === 'APPROVED'
        ? (applies ? 'Approved. The changes are applied.' : 'Approved and recorded. Follow it up from the visit.')
        : (applies ? 'Rejected. Nothing was changed.' : 'Rejected and recorded.'));
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const pending = approval.status === 'PENDING';
  const explained = approval.explanation;
  const approveLabel = explained && !explained.applies ? 'Approve' : 'Approve and apply';

  return (
    <article className="rounded-lg border bg-card p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="outline">{humanize(approval.kind)}</Badge>
            {approval.confidence !== null && <span className="num">Confidence {percent(approval.confidence)}</span>}
            <span className="num">{formatDayTime(approval.createdAt)}</span>
          </p>
          <h3 className="mt-2 text-lg font-semibold">{approval.title}</h3>
          {approval.appointment && (
            <p className="text-sm text-muted-foreground">
              {approval.appointment.customer.user.name}, {approval.appointment.vehicle.make} {approval.appointment.vehicle.model}
            </p>
          )}
        </div>
        {pending ? (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => decide.mutate('REJECTED')} disabled={decide.isPending}><X className="size-4" aria-hidden />Reject</Button>
            <Button onClick={() => decide.mutate('APPROVED')} disabled={decide.isPending}><Check className="size-4" aria-hidden />{decide.isPending ? 'Saving…' : approveLabel}</Button>
          </div>
        ) : (
          <Badge className={approval.status === 'APPROVED' ? 'bg-ok text-white' : 'bg-destructive text-white'}>
            {humanize(approval.status)}{approval.decidedBy && ` by ${approval.decidedBy.name}`}
          </Badge>
        )}
      </header>

      {explained && (
        <div className="mt-4 space-y-3 text-sm">
          <p>{explained.situation}</p>
          <div className="grid gap-3 md:grid-cols-3">
            <Points title="Why it needs you" items={explained.why} />
            <Points title="If you approve" items={explained.ifApproved} />
            <Points title="If you reject" items={explained.ifRejected} />
          </div>
        </div>
      )}

    </article>
  );
}

function Points({ title, items }: { title: string; items: string[] }) {
  return (
    <section className="rounded-md bg-muted/50 p-3">
      <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h4>
      <ul className="list-disc space-y-1 pl-4">{items.map((item) => <li key={item}>{item}</li>)}</ul>
    </section>
  );
}
