'use client';

import { PageHeader } from '@/components/shared/PageHeader';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { dealerService } from '@/services/dealer';
import { useAuthStore } from '@/store/auth';
import { formatDayTime, humanize } from '@/utils/format';
import { EmptyState } from '@/components/shared/PageHeader';

export default function EventLogPage() {
  const role = useAuthStore((s) => s.user?.role);
  const allowed = role === 'ADMIN';
  const logs = useLiveQuery(['audit'], dealerService.auditLogs, allowed);

  if (!allowed) return (<><PageHeader title="Event log" /><EmptyState title="Managers and admins only" hint="The event log records who changed what. Sign in as a manager to read it." /></>);

  return (
    <>
      <PageHeader title="Event log" description="Who changed what, newest first." />
      {logs.isLoading && <Skeleton className="h-64 w-full" />}
      <div className="overflow-x-auto rounded-lg border bg-card">
        <Table>
          <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Who</TableHead><TableHead>Action</TableHead><TableHead>Item</TableHead></TableRow></TableHeader>
          <TableBody>
            {logs.data?.map((entry) => (
              <TableRow key={entry.id}>
                <TableCell className="num whitespace-nowrap">{formatDayTime(entry.createdAt)}</TableCell>
                <TableCell>{entry.user ? `${entry.user.name} (${humanize(entry.user.role)})` : 'System'}</TableCell>
                <TableCell className="font-medium">{humanize(entry.action)}</TableCell>
                <TableCell className="text-muted-foreground">{entry.entity}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
