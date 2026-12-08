'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { EmptyState, PageHeader } from '@/components/shared/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { cn } from '@/lib/utils';
import { dealerService } from '@/services/dealer';
import type { InventoryRow } from '@/types';
import { formatInr } from '@/utils/format';

function QuantityCell({ row }: { row: InventoryRow }) {
  const client = useQueryClient();
  const [value, setValue] = useState(String(row.quantity));
  const save = useMutation({
    mutationFn: () => dealerService.updateStock(row.id, Number(value)),
    onSuccess: () => { client.invalidateQueries({ queryKey: ['inventory'] }); client.invalidateQueries({ queryKey: ['summary'] }); toast.success(`${row.part.name} updated`); },
    onError: (error: Error) => toast.error(error.message),
  });
  const dirty = Number(value) !== row.quantity;
  return (
    <div className="flex items-center gap-2">
      <Input type="number" min={0} className="num h-8 w-20" value={value} aria-label={`Quantity of ${row.part.name}`} onChange={(e) => setValue(e.target.value)} />
      {dirty && <Button size="sm" variant="outline" onClick={() => save.mutate()} disabled={save.isPending}>Save</Button>}
    </div>
  );
}

export default function InventoryPage() {
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [page, setPage] = useState(1);
  const query = `pageSize=20&page=${page}${search ? `&search=${encodeURIComponent(search)}` : ''}${lowOnly ? '&lowStock=true' : ''}`;
  const inventory = useLiveQuery(['inventory', query], () => dealerService.inventory(query), false);
  const meta = inventory.data?.meta;

  return (
    <>
      <PageHeader title="Inventory" description="Stock at this dealership. Low stock means at or below the reorder level." />
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <Input className="w-72" placeholder="Search part name or SKU" aria-label="Search parts" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <label className="flex items-center gap-2 text-sm"><Switch checked={lowOnly} onCheckedChange={(v) => { setLowOnly(v); setPage(1); }} />Low stock only</label>
      </div>
      {inventory.isLoading && <Skeleton className="h-64 w-full" />}
      {inventory.data?.data.length === 0 && <EmptyState title="No parts match" />}
      {!!inventory.data?.data.length && (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader><TableRow><TableHead>Part</TableHead><TableHead>SKU</TableHead><TableHead>Category</TableHead><TableHead className="text-right">Price</TableHead><TableHead>In stock</TableHead><TableHead>Reorder at</TableHead></TableRow></TableHeader>
            <TableBody>
              {inventory.data.data.map((row) => (
                <TableRow key={row.id} className={cn(row.quantity <= row.reorderLevel && 'bg-amber/10')}>
                  <TableCell className="font-medium">{row.part.name}{row.part.safetyCritical && <ShieldAlert className="ml-1.5 inline size-3.5 text-[#7a5600]" aria-label="Safety-critical" />}</TableCell>
                  <TableCell className="num text-xs text-muted-foreground">{row.part.sku}</TableCell>
                  <TableCell>{row.part.category.toLowerCase()}</TableCell>
                  <TableCell className="num text-right">{formatInr(row.part.unitPriceInr)}</TableCell>
                  <TableCell><QuantityCell key={`${row.id}-${row.quantity}`} row={row} /></TableCell>
                  <TableCell className="num">{row.reorderLevel}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {meta && meta.totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm">
          <span className="text-muted-foreground num">Page {meta.page} of {meta.totalPages}, {meta.total} items</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
            <Button variant="outline" size="sm" disabled={page >= meta.totalPages} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        </div>
      )}
    </>
  );
}
