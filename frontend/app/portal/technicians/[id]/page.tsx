'use client';

import { useQuery } from '@tanstack/react-query';
import { MessageCircle, Star } from 'lucide-react';
import Link from 'next/link';
import { use } from 'react';
import { CheckupBooking } from '@/components/customer/CheckupBooking';
import { TechnicianFacts } from '@/components/customer/TechnicianCard';
import { MyVisits, TechnicianServices } from '@/components/customer/TechnicianHistory';
import { TechnicianPhoto } from '@/components/shared/TechnicianPhoto';
import { TechnicianRating } from '@/components/shared/TechnicianRating';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { technicianDirectory } from '@/services/technicians';
import { formatDay } from '@/utils/format';

export default function TechnicianPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t, lang } = useI18n();
  const query = useQuery({ queryKey: ['technician', id, lang], queryFn: () => technicianDirectory.detail(id, lang) });

  if (query.isLoading) return <Skeleton className="h-96 w-full" />;
  const technician = query.data;
  if (!technician) return <p role="alert" className="text-sm text-destructive">{(query.error as Error | null)?.message}</p>;
  const comments = technician.reviews.filter((r) => r.comment);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,20rem)_1fr]">
      <section className="space-y-4 rounded-xl border bg-card p-5">
        <TechnicianPhoto name={technician.name} url={technician.photoUrl} className="size-24 text-2xl" />
        <h1 className="text-2xl font-semibold">{technician.name}</h1>
        <TechnicianRating rating={technician.rating} />
        {technician.bio && <p className="text-sm">{technician.bio}</p>}
        <TechnicianFacts technician={technician} />
        {technician.specializations.length > 0 && <p className="text-sm text-muted-foreground">{technician.specializations.join(', ')}</p>}
      </section>

      <div className="space-y-6">
        <MyVisits name={technician.name} visits={technician.myVisits ?? []} onRated={() => query.refetch()} />
        <TechnicianServices name={technician.name} services={technician.services ?? []} />
        {technician.accepting && (
          <>
            <section className="rounded-xl border bg-card p-5" aria-labelledby="pick-time">
              <h2 id="pick-time" className="mb-3 text-xl font-semibold">{t('techs.pickTime')}</h2>
              <CheckupBooking technicianId={technician.id} name={technician.name} days={technician.days} />
            </section>
            <section className="rounded-xl border bg-card p-5" aria-labelledby="chat-first">
              <h2 id="chat-first" className="text-xl font-semibold">{t('techs.chatFirst')}</h2>
              <p className="mb-3 mt-1 text-sm text-muted-foreground">{t('techs.chatFirstHint')}</p>
              <Button asChild variant="outline"><Link href={`/portal/complaint/new?technician=${technician.id}`}><MessageCircle className="size-4" aria-hidden />{t('techs.chatFirst')}</Link></Button>
            </section>
          </>
        )}
        <section className="rounded-xl border bg-card p-5" aria-labelledby="said">
          <h2 id="said" className="mb-3 text-xl font-semibold">{t('techs.reviews')}</h2>
          {comments.length === 0 && <p className="text-sm text-muted-foreground">{t('techs.noReviews')}</p>}
          <ul className="space-y-3">
            {comments.map((review) => (
              <li key={review.createdAt} className="border-t pt-3 text-sm first:border-0 first:pt-0">
                <p className="flex items-center gap-1.5 font-medium"><Star className="size-4 fill-amber text-amber" aria-hidden />{t('rate.stars', { n: String(review.stars) })}</p>
                <p>{review.comment}</p>
                <p className="text-xs text-muted-foreground">{formatDay(review.createdAt)}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
