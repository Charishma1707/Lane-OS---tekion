'use client';

import { Star } from 'lucide-react';
import { useT } from '@/lib/i18n/I18nProvider';

export function TechnicianRating({ rating }: { rating: { average: number | null; count: number } }) {
  const t = useT();
  if (!rating.count) return <p className="text-sm text-muted-foreground">{t('techs.noRating')}</p>;
  return (
    <p className="flex items-center gap-1.5 text-sm font-medium">
      <Star className="size-4 fill-amber text-amber" aria-hidden />
      <span>{t('techs.rating', { average: String(rating.average), count: String(rating.count) })}</span>
    </p>
  );
}
