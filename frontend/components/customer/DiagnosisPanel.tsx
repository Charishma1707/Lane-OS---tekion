'use client';

import { ConfidenceMeter } from '@/components/shared/ConfidenceMeter';
import { fileUrl } from '@/lib/api';
import { useT } from '@/lib/i18n/I18nProvider';
import type { Complaint } from '@/types';
import { formatDuration, formatInr, plainExplanation } from '@/utils/format';

/** The fault name the backend uses when a technician has to look at the car before anyone can say more. */
export const INSPECTION_FAULT = 'Needs inspection';

/** What seems wrong so far and which service to book, with its starting price. Parts are never guessed. */
export function DiagnosisPanel({ complaint }: { complaint: Complaint }) {
  const t = useT();
  const diagnosis = complaint.diagnosis;
  if (!diagnosis) return null;
  const inspection = diagnosis.fault === INSPECTION_FAULT;
  const photos = complaint.images.filter((i) => !i.unavailable);
  const visionNote = complaint.images.find((i) => i.visionSummary)?.visionSummary;

  return (
    <section className="rounded-xl border bg-card p-5 sm:p-7" aria-labelledby="diagnosis-title">
      {!inspection && <p className="text-sm text-muted-foreground">{t('chat.mostLikely')}</p>}
      <h2 id="diagnosis-title" className="mt-1 text-3xl font-semibold">{inspection ? t('chat.inspection') : diagnosis.fault}</h2>
      {inspection && <p className="mt-2 font-medium">{t('chat.inspectionCost')}</p>}
      <p className="mt-2 max-w-prose text-sm text-muted-foreground">{plainExplanation(diagnosis.explanation)}</p>

      {complaint.transcript && <p className="mt-3 rounded-md bg-muted px-3 py-2 text-sm"><span className="font-medium">{t('chat.heard')}</span> {complaint.transcript}</p>}
      {visionNote && <p className="mt-3 rounded-md bg-muted px-3 py-2 text-sm"><span className="font-medium">{t('chat.inPhoto')}</span> {visionNote}</p>}

      {!inspection && (
        <div className="mt-6 grid gap-8 md:grid-cols-[1.1fr_1fr]">
          <ConfidenceMeter diagnosis={diagnosis} />
          <dl className="grid grid-cols-2 content-start gap-x-6 gap-y-4 text-sm">
            {diagnosis.recommendedService && <div className="col-span-2"><dt className="text-muted-foreground">{t('chat.service')}</dt><dd className="text-lg font-semibold">{diagnosis.recommendedService}</dd></div>}
            <div><dt className="text-muted-foreground">{t('chat.priority')}</dt><dd className="font-medium">{t(`tech.SEVERITY.${diagnosis.severity}`)}</dd></div>
            <div><dt className="text-muted-foreground">{t('chat.estimatedTime')}</dt><dd className="num font-medium">{formatDuration(diagnosis.estimatedMinutes)}</dd></div>
            <div className="col-span-2">
              <dt className="text-muted-foreground">{t('chat.startingPrice')}</dt>
              <dd className="num text-lg font-semibold">{diagnosis.estimatedCostInr > 0 ? formatInr(diagnosis.estimatedCostInr) : t('chat.inspectionCost')}</dd>
              <dd className="mt-1 text-xs text-muted-foreground">{t('chat.priceNote')}</dd>
            </div>
          </dl>
        </div>
      )}

      {photos.length > 0 && (
        <ul className="mt-5 flex flex-wrap gap-2">
          {photos.map((image) => (
            // eslint-disable-next-line @next/next/no-img-element
            <li key={image.id}><img src={fileUrl(image.url)} alt={t('chat.photoAlt')} className="size-16 rounded-md border object-cover" /></li>
          ))}
        </ul>
      )}

      {diagnosis.safetyWarning && (
        <div className="mt-5 rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-sm">
          <p className="font-semibold text-destructive">{t('diag.safetyTitle')}</p>
          <p className="mt-1">{diagnosis.safetyWarning}</p>
        </div>
      )}
    </section>
  );
}
