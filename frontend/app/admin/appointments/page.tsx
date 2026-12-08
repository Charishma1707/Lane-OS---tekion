'use client';

import Link from 'next/link';
import { useState } from 'react';
import { EmptyState, PageHeader } from '@/components/shared/PageHeader';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { dealerService } from '@/services/dealer';
import { formatTime, todayIst } from '@/utils/format';

const STATUSES = ['ALL', 'CONFIRMED', 'IN_PROGRESS', 'DELAYED', 'PENDING', 'COMPLETED', 'CANCELLED'];

export default function DealerAppointmentsPage() {
  const [date, setDate] = useState(todayIst());
  const [status, setStatus] = useState('ALL');
  const query = `&date=${date}${status !== 'ALL' ? `&status=${status}` : ''}`;
  const appointments = useLiveQuery(['appointments', query], () => dealerService.appointments(query));

  return (
    <>
      <PageHeader title="Appointments" description="Everything booked for the selected day, in slot order." />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="text-sm">Day<Input type="date" className="mt-1 w-44" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className="text-sm">Status
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="mt-1 w-44"><SelectValue /></SelectTrigger>
            <SelectContent>{STATUSES.map((s) => <SelectItem key={s} value={s}>{s === 'ALL' ? 'All statuses' : s.replace('_', ' ').toLowerCase()}</SelectItem>)}</SelectContent>
          </Select>
        </label>
      </div>

      {appointments.isLoading && <Skeleton className="h-64 w-full" />}
      {appointments.data?.length === 0 && <EmptyState title="No appointments match" hint="Try another day or status." />}
      {!!appointments.data?.length && (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader><TableRow><TableHead>Time</TableHead><TableHead>Customer</TableHead><TableHead>Vehicle</TableHead><TableHead>Service</TableHead><TableHead>Technician</TableHead><TableHead>Bay</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
            <TableBody>
              {appointments.data.map((a) => (
                <TableRow key={a.id} className="cursor-pointer">
                  <TableCell className="num whitespace-nowrap"><Link href={`/admin/appointments/${a.id}`} className="font-medium underline-offset-4 hover:underline">{formatTime(a.slotStart)}</Link></TableCell>
                  <TableCell>{a.customer.user.name}</TableCell>
                  <TableCell>{a.vehicle.make} {a.vehicle.model}</TableCell>
                  <TableCell>{a.serviceType}{a.source === 'WALK_IN' && <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 text-xs">walk-in</span>}</TableCell>
                  <TableCell>{a.technician?.name ?? <span className="text-muted-foreground">Unassigned</span>}</TableCell>
                  <TableCell>{a.bay?.code ?? <span className="text-muted-foreground">None</span>}</TableCell>
                  <TableCell><StatusBadge status={a.status} workState={a.workState} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
