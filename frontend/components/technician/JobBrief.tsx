'use client';

import { ClipboardList, ShieldAlert } from 'lucide-react';
import { useT } from '@/lib/i18n/I18nProvider';
import type { JobDetail } from '@/services/technician';
import { percent } from '@/utils/format';

/** One page for the technician: what is probably wrong, what the customer told us, what is still unknown, what to check first. */
export function JobBrief({ brief }: { brief: NonNullable<JobDetail['brief']> }) {
  const t = useT();
  return (
    <section className="rounded-lg border border-primary/30 bg-primary/5 p-4" aria-labelledby="brief-title">
      <h2 id="brief-title" className="mb-2 flex items-center gap-2 text-base font-semibold"><ClipboardList className="size-4" aria-hidden />{t('tech.brief.title')}</h2>
      <p className="text-sm">{brief.summary}</p>

      {brief.safetyNotes.length > 0 && (
        <ul className="mt-3 space-y-1" role="alert">
          {brief.safetyNotes.map((note) => <li key={note} className="flex items-start gap-1.5 text-sm font-medium text-destructive"><ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{note}</li>)}
        </ul>
      )}

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <h3 className="mb-1 text-sm font-medium">{t('tech.brief.causes')}</h3>
          <ul className="space-y-1 text-sm">{brief.likelyCauses.map((c) => (
            <li key={c.fault} className="flex items-center justify-between gap-2"><span>{c.fault}</span><span className="num text-muted-foreground">{percent(c.probability)}</span></li>))}</ul>
        </div>
        <div>
          <h3 className="mb-1 text-sm font-medium">{t('tech.brief.checks')}</h3>
          {brief.firstChecks.length === 0 ? <p className="text-sm text-muted-foreground">{t('tech.job.noProcedure')}</p>
            : <ol className="list-decimal space-y-0.5 pl-5 text-sm">{brief.firstChecks.map((c) => <li key={c}>{c}</li>)}</ol>}
        </div>
      </div>

      <h3 className="mb-1 mt-4 text-sm font-medium">{t('tech.brief.facts')}</h3>
      {brief.facts.length === 0 ? <p className="text-sm text-muted-foreground">{t('tech.brief.noFacts')}</p> : (
        <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
          {brief.facts.map((f) => <div key={f.key}><dt className="text-xs text-muted-foreground">{t(`tech.fact.${f.key}`)}</dt><dd>{f.value}</dd></div>)}
        </dl>
      )}

      {brief.unknown.length > 0 && (
        <p className="mt-3 text-sm text-muted-foreground">{t('tech.brief.askCustomer')}: {brief.unknown.map((k) => t(`tech.fact.${k}`)).join(', ')}</p>
      )}
    </section>
  );
}
