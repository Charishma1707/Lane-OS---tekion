'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { PartDelay } from '@/components/dealer/PartDelay';
import { Button } from '@/components/ui/button';
import { warehouseService, type MissingPart } from '@/services/warehouses';
import { formatDayTime } from '@/utils/format';

/** The parts a waiting job still lacks, with the one action each needs: order it, or mark it as here. */
export function MissingParts({ appointmentId, onChanged }: { appointmentId: string; onChanged: () => void }) {
  const client = useQueryClient();
  const parts = useQuery({ queryKey: ['missing-parts', appointmentId], queryFn: () => warehouseService.missing(appointmentId) });
  const act = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSuccess: () => { client.invalidateQueries({ queryKey: ['missing-parts', appointmentId] }); onChanged(); toast.success('Saved'); },
    onError: (error: Error) => toast.error(error.message),
  });

  const row = (part: MissingPart) => {
    if (part.reserved) {
      return (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p>Set aside at {part.reserved.from}, expected {formatDayTime(part.reserved.expectedAt)}.</p>
          <div className="flex flex-wrap gap-2">
            <PartDelay requestId={part.requestId} partName={part.partName} onDone={() => { client.invalidateQueries({ queryKey: ['missing-parts', appointmentId] }); onChanged(); }} />
            <Button size="sm" disabled={act.isPending} onClick={() => act.mutate(() => warehouseService.decide(part.requestId, 'ARRIVED'))}>Received</Button>
          </div>
        </div>
      );
    }
    if (part.order) {
      const { id, from, expectedAt } = part.order;
      return (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p>Ordered from {from}, expected {formatDayTime(expectedAt)}.</p>
          <Button size="sm" disabled={act.isPending} onClick={() => act.mutate(() => warehouseService.decideOrder(id, 'RECEIVED'))}>Mark received</Button>
        </div>
      );
    }
    if (!part.options.length || !part.partId) return <p className="text-muted-foreground">No warehouse has this part free right now.</p>;
    const partId = part.partId;
    return (
      <ul className="space-y-2">
        {part.options.map((o) => (
          <li key={o.warehouseId} className="flex flex-wrap items-center justify-between gap-2">
            <p>{o.name}, {o.city}: {o.distanceKm} km{o.estimated ? ' (estimate)' : ' by road'}, {o.available} in stock, arrives {formatDayTime(o.expectedAt)}</p>
            <Button size="sm" variant="outline" disabled={act.isPending} aria-label={`Order from ${o.name}`}
              onClick={() => act.mutate(() => warehouseService.order({ warehouseId: o.warehouseId, partId, quantity: part.quantity, appointmentId }))}>Order</Button>
          </li>
        ))}
      </ul>
    );
  };

  if (parts.data && !parts.data.length) return null;
  if (parts.error) return <p role="alert" className="text-sm text-destructive">{(parts.error as Error).message}</p>;
  return (
    <>
    <section aria-label="Parts this job is waiting for" className="space-y-3 rounded-lg border-2 border-amber bg-card p-4 text-sm">
      <div>
        <h2 className="text-lg font-semibold">Waiting for parts</h2>
        <p className="text-muted-foreground">The time is set and sent to the customer and technician once every part is here.</p>
      </div>
      {parts.data?.map((part) => (
        <div key={part.requestId} className="space-y-2 border-t pt-3">
          <p className="font-medium">{part.quantity} × {part.partName}</p>
          {row(part)}
        </div>
      ))}
    </section>
    </>
  );
}
