'use client';

import Link from 'next/link';
import { TechnicianPhoto } from '@/components/shared/TechnicianPhoto';
import { TechnicianRating } from '@/components/shared/TechnicianRating';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useT } from '@/lib/i18n/I18nProvider';
import { LANGUAGES } from '@/lib/i18n/languages';
import type { TechnicianCardData } from '@/services/technicians';
import { formatDayTime, formatMinuteOfDay } from '@/utils/format';

export const languageNames = (codes: string[]) => codes.map((code) => LANGUAGES.find((l) => l.code === code)?.native ?? code).join(', ');

/** Everything a customer compares: who they are, what they do, how others rated them and when they work. */
export function TechnicianFacts({ technician }: { technician: TechnicianCardData }) {
  const t = useT();
  return (
    <div className="space-y-2">
      <ul className="flex flex-wrap gap-1.5" aria-label={t('techs.skills')}>
        {technician.skills.map((skill) => <li key={skill}><Badge variant="secondary">{skill}</Badge></li>)}
      </ul>
      <dl className="space-y-1 text-sm text-muted-foreground">
        <dd>{t('techs.experience', { years: String(technician.experienceYears) })}</dd>
        {technician.languages.length > 0 && <dd>{t('techs.speaks', { languages: languageNames(technician.languages) })}</dd>}
        <dd>{t('techs.hours', { from: formatMinuteOfDay(technician.shiftStartMin), to: formatMinuteOfDay(technician.shiftEndMin) })}</dd>
      </dl>
      <p className="text-sm font-medium">
        {!technician.accepting ? t('techs.away') : technician.nextFree ? t('techs.nextFree', { when: formatDayTime(technician.nextFree) }) : t('techs.noFree')}
      </p>
    </div>
  );
}

export function TechnicianCard({ technician }: { technician: TechnicianCardData }) {
  const t = useT();
  return (
    <article className="lift flex flex-col gap-4 rounded-2xl border bg-card p-5">
      <div className="flex items-center gap-4">
        <TechnicianPhoto name={technician.name} url={technician.photoUrl} />
        <div>
          <h2 className="text-lg font-semibold">{technician.name}</h2>
          <TechnicianRating rating={technician.rating} />
        </div>
      </div>
      <TechnicianFacts technician={technician} />
      <Button asChild className="mt-auto" variant={technician.accepting ? 'default' : 'outline'}>
        <Link href={`/portal/technicians/${technician.id}`} aria-label={`${t('techs.view')} ${technician.name}`}>{t('techs.view')}</Link>
      </Button>
    </article>
  );
}
