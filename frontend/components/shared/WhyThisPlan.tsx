'use client';

import { Check } from 'lucide-react';
import { useI18n } from '@/lib/i18n/I18nProvider';
import type { PlanReasons } from '@/types';

function Reasons({ title, lines }: { title: string; lines: string[] }) {
  return (
    <div>
      <h3 className="font-semibold">{title}</h3>
      <ul className="mt-2 space-y-1.5">
        {lines.map((line) => (
          <li key={line} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden /><span>{line}</span></li>
        ))}
      </ul>
    </div>
  );
}

/** Why this technician and this time, in the customer's words. Only the reasons that are true are listed. */
export function WhyThisPlan({ reasons }: { reasons: PlanReasons | undefined }) {
  const { t, lang } = useI18n();
  if (!reasons) return null;
  const { technician, scheduled, changed, waitsForPart, weighed, speaksPreferred } = reasons;

  const who = technician ? [
    ...(technician.trained ? [t('pick.trained')] : []),
    ...(scheduled ? [t('pick.free')] : []),
    ...(speaksPreferred ? [t('pick.language')] : []),
  ] : [];
  const when = [
    ...(changed ? [t('pick.changed')] : scheduled ? [t(weighed ? 'pick.balanced' : 'pick.firstOpening')] : []),
    ...(waitsForPart ? [t('pick.part')] : []),
  ];
  if (!who.length && !when.length) return null;

  const languageName = new Intl.DisplayNames([lang], { type: 'language' });
  const experience = technician?.experienceYears ?? 0;

  return (
    <section className="rounded-xl border bg-card p-5 text-sm sm:p-7" aria-label={t('pick.title')}>
      <h2 className="text-xl font-semibold">{t('pick.title')}</h2>
      <div className="mt-4 grid gap-6 md:grid-cols-2">
        {technician && who.length > 0 && (
          <div>
            <Reasons title={t('pick.who', { name: technician.name })} lines={who} />
            <p className="mt-3 flex flex-wrap gap-x-4 text-muted-foreground">
              {experience > 0 && <span>{experience === 1 ? t('pick.experienceOne') : t('pick.experience', { n: experience })}</span>}
              {technician.languages.length > 0 && <span>{t('pick.speaks', { languages: technician.languages.map((code) => languageName.of(code) ?? code).join(', ') })}</span>}
            </p>
          </div>
        )}
        {when.length > 0 && <Reasons title={t('pick.when')} lines={when} />}
      </div>
    </section>
  );
}
