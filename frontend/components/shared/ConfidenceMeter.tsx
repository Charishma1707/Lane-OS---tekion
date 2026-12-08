'use client';

import { useT } from '@/lib/i18n/I18nProvider';
import { cn } from '@/lib/utils';
import type { Diagnosis } from '@/types';

const SURE = 0.95; // at or above this the diagnosis is shown as confident
const LIKELY = 0.6;

/**
 * How sure we are, in words and three steps. No percentages: the overall figure is calibrated and its parts are not,
 * so showing both side by side made a 1% headline sit above a 31% part, which customers read as an error.
 */
export function ConfidenceMeter({ diagnosis }: { diagnosis: Pick<Diagnosis, 'confidence' | 'confidenceBreakdown'> }) {
  const t = useT();
  const { confidence } = diagnosis;
  const level = confidence >= SURE ? 3 : confidence >= LIKELY ? 2 : 1;
  const label = level === 3 ? t('conf.sure') : level === 2 ? t('conf.likely') : t('conf.more');
  const tone = level === 3 ? 'bg-ok' : level === 2 ? 'bg-primary' : 'bg-signal';

  return (
    <div>
      <p className={cn('text-lg font-semibold', level === 3 ? 'text-ok' : level === 1 && 'text-[#b4440a]')}>{label}</p>
      <div className="mt-2 grid grid-cols-3 gap-1" role="img" aria-label={label}>
        {[1, 2, 3].map((step) => <div key={step} className={cn('h-2.5 rounded', step <= level ? tone : 'bg-muted')} />)}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">{t('conf.note')}</p>
    </div>
  );
}
