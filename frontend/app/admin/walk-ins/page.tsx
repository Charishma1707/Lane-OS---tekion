'use client';

import Link from 'next/link';
import { WalkInForm } from '@/components/dealer/WalkInForm';
import { EmptyState, PageHeader } from '@/components/shared/PageHeader';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { cn } from '@/lib/utils';
import { dealerService } from '@/services/dealer';
import { formatTime } from '@/utils/format';

export default function WalkInsPage() {
  const walkIns = useLiveQuery(['walk-ins'], dealerService.walkIns);
  return (
    <>
      <PageHeader title="Walk-ins" description="Customers without a booking. They are fitted into free time without moving confirmed jobs." />
      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <section aria-labelledby="today">
          <h2 id="today" className="mb-3 text-xl font-semibold">Today</h2>
          {walkIns.data?.length === 0 && <EmptyState title="No walk-ins today" />}
          <ul className="divide-y rounded-lg border bg-card">
            {walkIns.data?.map((a) => (
              <li key={a.id}>
                <Link href={`/admin/appointments/${a.id}`} className={cn('flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/50')}>
                  <span>
                    <span className="block text-sm font-medium">{a.customer.user.name}, {a.vehicle.make} {a.vehicle.model}</span>
                    <span className="num text-xs text-muted-foreground">{a.serviceType}, {formatTime(a.slotStart)}{a.bay && `, ${a.bay.code}`}</span>
                  </span>
                  <StatusBadge status={a.status} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <WalkInForm />
      </div>
    </>
  );
}
