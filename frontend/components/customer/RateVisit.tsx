'use client';

import { useMutation } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useT } from '@/lib/i18n/I18nProvider';
import { cn } from '@/lib/utils';
import { technicianDirectory, type VisitRating } from '@/services/technicians';

/** Shown on a finished visit: rate it once, then see what was given. */
export function RateVisit({ appointmentId, rating, onRated }: { appointmentId: string; rating: VisitRating | null; onRated?: () => void }) {
  const t = useT();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [sent, setSent] = useState<VisitRating | null>(null);
  const send = useMutation({
    mutationFn: () => technicianDirectory.rate(appointmentId, { stars, comment: comment.trim() || undefined }),
    onSuccess: (saved) => { setSent(saved); onRated?.(); },
    onError: (error: Error) => toast.error(error.message),
  });
  const given = rating ?? sent;
  if (given) return <p className="rounded-xl border bg-card p-4 text-sm font-medium">{t('rate.thanks', { n: String(given.stars) })}</p>;

  return (
    <form className="space-y-3 rounded-xl border-2 border-amber bg-card p-5" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
      <div>
        <h2 className="text-xl font-semibold">{t('rate.title')}</h2>
        <p className="text-sm text-muted-foreground">{t('rate.hint')}</p>
      </div>
      <div className="flex gap-1" role="radiogroup" aria-label={t('rate.title')}>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="cursor-pointer rounded-md p-1 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
            <input type="radio" name="stars" className="sr-only" checked={stars === n} onChange={() => setStars(n)} aria-label={t('rate.stars', { n: String(n) })} />
            <Star className={cn('size-7', n <= stars ? 'fill-amber text-amber' : 'text-muted-foreground')} aria-hidden />
          </label>
        ))}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="rating-comment">{t('rate.comment')}</Label>
        <Textarea id="rating-comment" rows={2} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} />
      </div>
      <Button type="submit" disabled={!stars || send.isPending}>{t('rate.submit')}</Button>
    </form>
  );
}
