'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { PartDelay } from '@/components/dealer/PartDelay';
import { EmptyState, PageHeader } from '@/components/shared/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { warehouseService, type StockRow } from '@/services/warehouses';

const fail = (e: Error) => toast.error(e.message);
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function Requests() {
  const client = useQueryClient();
  const requests = useLiveQuery(['part-requests'], warehouseService.requests, false);
  const decide = useMutation({
    mutationFn: (v: { id: string; action: 'ARRIVED' | 'REJECTED' }) => warehouseService.decide(v.id, v.action),
    onSuccess: () => { refresh(); toast.success('Part request updated'); },
    onError: fail,
  });
  function refresh() { client.invalidateQueries({ queryKey: ['part-requests'] }); client.invalidateQueries({ queryKey: ['warehouses'] }); }
  if (requests.isLoading) return <Skeleton className="h-32 w-full" />;
  if (!requests.data?.length) return <EmptyState title="No parts have been requested yet" />;
  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <Table>
        <TableHeader><TableRow><TableHead>Part</TableHead><TableHead>Job</TableHead><TableHead>Coming from</TableHead><TableHead>Expected delivery</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
        <TableBody>
          {requests.data.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="font-medium">{r.quantity} × {r.reservation?.part.name ?? r.partName}</TableCell>
              <TableCell>{r.appointment.vehicle.registrationNo}<span className="block text-xs text-muted-foreground">{r.appointment.serviceType}</span></TableCell>
              <TableCell>{!r.reservation ? 'Not found in stock' : r.reservation.warehouse?.name ?? 'Our own store'}
                {r.reservation?.distanceKm != null && <span className="num block text-xs text-muted-foreground">{r.reservation.distanceKm} km{r.reservation.estimated ? ' (estimate)' : ' by road'}</span>}</TableCell>
              <TableCell className="num">{r.reservation ? when(r.reservation.expectedAt) : ''}</TableCell>
              <TableCell><Badge variant="outline">{r.status.toLowerCase()}</Badge></TableCell>
              <TableCell className="space-x-2 whitespace-nowrap text-right">
                {r.status !== 'ARRIVED' && r.status !== 'REJECTED' && <Button size="sm" onClick={() => decide.mutate({ id: r.id, action: 'ARRIVED' })} disabled={decide.isPending}>Received</Button>}
                {r.status === 'ORDERED' && r.reservation && <PartDelay requestId={r.id} partName={r.reservation.part.name} onDone={refresh} />}
                {r.status !== 'REJECTED' && <Button size="sm" variant="outline" onClick={() => decide.mutate({ id: r.id, action: 'REJECTED' })} disabled={decide.isPending}>Cancel</Button>}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function OrderPart({ warehouseId, row }: { warehouseId: string; row: StockRow }) {
  const client = useQueryClient();
  const [value, setValue] = useState('1');
  const free = Math.max(row.quantity - row.onOrder, 0);
  const place = useMutation({
    mutationFn: () => warehouseService.order({ warehouseId, partId: row.partId, quantity: Number(value) }),
    onSuccess: () => { client.invalidateQueries({ queryKey: ['warehouse-stock'] }); client.invalidateQueries({ queryKey: ['warehouse-orders'] }); toast.success(`${row.part.name} ordered`); },
    onError: fail,
  });
  return (
    <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); place.mutate(); }}>
      <Input type="number" min={1} max={free} className="num h-8 w-20" value={value} aria-label={`Quantity of ${row.part.name} to order`} onChange={(e) => setValue(e.target.value)} disabled={!free} />
      <Button type="submit" size="sm" variant="outline" disabled={!free || place.isPending}>Order</Button>
    </form>
  );
}

function Orders({ id, name }: { id: string; name: string }) {
  const client = useQueryClient();
  const orders = useLiveQuery(['warehouse-orders', id], () => warehouseService.orders(id), false);
  const decide = useMutation({
    mutationFn: (v: { orderId: string; action: 'RECEIVED' | 'CANCELLED' }) => warehouseService.decideOrder(v.orderId, v.action),
    onSuccess: (_result, v) => {
      for (const key of ['warehouse-orders', 'warehouse-stock', 'warehouses', 'part-requests']) client.invalidateQueries({ queryKey: [key] });
      toast.success(v.action === 'RECEIVED' ? 'Received into our store' : 'Order cancelled');
    },
    onError: fail,
  });
  return (
    <section aria-label={`Orders from ${name}`} className="mt-4">
      <h3 className="mb-2 font-semibold">Orders from {name}</h3>
      {!orders.data?.length ? <p className="text-sm text-muted-foreground">Nothing has been ordered from here yet.</p> : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader><TableRow><TableHead>Part</TableHead><TableHead>For</TableHead><TableHead>Expected</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>{orders.data.map((o) => (
              <TableRow key={o.id}>
                <TableCell className="font-medium">{o.quantity} × {o.part.name}</TableCell>
                <TableCell>{o.appointment ? <Link className="underline underline-offset-4" href={`/admin/appointments/${o.appointment.id}`}>{o.appointment.vehicle.registrationNo}</Link> : 'Our store'}</TableCell>
                <TableCell className="num">{when(o.expectedAt)}</TableCell>
                <TableCell><Badge variant="outline">{o.status.toLowerCase()}</Badge></TableCell>
                <TableCell className="space-x-2 whitespace-nowrap text-right">{o.status === 'ORDERED' && (
                  <>
                    <Button size="sm" disabled={decide.isPending} onClick={() => decide.mutate({ orderId: o.id, action: 'RECEIVED' })}>Mark received</Button>
                    <Button size="sm" variant="outline" disabled={decide.isPending} onClick={() => decide.mutate({ orderId: o.id, action: 'CANCELLED' })}>Cancel order</Button>
                  </>
                )}</TableCell>
              </TableRow>))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}

function Stock({ id, name, canOrder }: { id: string; name: string; canOrder: boolean }) {
  const [search, setSearch] = useState('');
  const stock = useLiveQuery(['warehouse-stock', id, search], () => warehouseService.stock(id, search), false);
  return (
    <section aria-label={`Stock at ${name}`} className="mt-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Stock at {name}</h3>
        <Input className="w-72" placeholder="Search part name or SKU" aria-label="Search stock" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
      <div className="max-h-96 overflow-auto rounded-lg border bg-card">
        <Table>
          <TableHeader><TableRow><TableHead>Part</TableHead><TableHead>SKU</TableHead><TableHead>In stock</TableHead><TableHead>On order</TableHead><TableHead>Order</TableHead></TableRow></TableHeader>
          <TableBody>{stock.data?.map((row) => (
            <TableRow key={row.id}>
              <TableCell>{row.part.name}</TableCell><TableCell className="num text-xs">{row.part.sku}</TableCell>
              <TableCell className="num">{row.quantity}</TableCell><TableCell className="num">{row.onOrder || ''}</TableCell>
              <TableCell>{canOrder ? <OrderPart warehouseId={id} row={row} /> : <span className="text-muted-foreground">Not in use</span>}</TableCell>
            </TableRow>))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

export default function WarehousesPage() {
  const warehouses = useLiveQuery(['warehouses'], warehouseService.list, false);
  const [selected, setSelected] = useState<string | null>(null);
  const current = warehouses.data?.find((w) => w.id === selected);

  return (
    <>
      <PageHeader title="Warehouses" description="Each part requested for a job, where it is coming from and when it is expected. Mark it received, or say how many days late it is to reschedule the visit." />
      <h2 className="mb-2 text-lg font-semibold">Parts requested for jobs</h2>
      <Requests />
      <h2 className="mb-2 mt-6 text-lg font-semibold">Warehouses</h2>
      {warehouses.isLoading && <Skeleton className="h-40 w-full" />}
      {!!warehouses.data?.length && (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>City</TableHead><TableHead>Parts in stock</TableHead><TableHead>Dispatch time</TableHead><TableHead>Use</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>{warehouses.data.map((w) => (
              <TableRow key={w.id}>
                <TableCell className="font-medium">{w.name}</TableCell><TableCell>{w.city}</TableCell>
                <TableCell className="num">{w.partsInStock}</TableCell><TableCell className="num">{w.dispatchHours} h</TableCell>
                <TableCell>{w.isActive ? 'In use' : 'Not in use'}</TableCell>
                <TableCell className="text-right"><Button size="sm" variant="outline" aria-pressed={selected === w.id} onClick={() => setSelected(w.id)}>Open</Button></TableCell>
              </TableRow>))}
            </TableBody>
          </Table>
        </div>
      )}
      {current && (
        <div key={current.id}>
          <Orders id={current.id} name={current.name} />
          <Stock id={current.id} name={current.name} canOrder={current.isActive} />
        </div>
      )}
    </>
  );
}
