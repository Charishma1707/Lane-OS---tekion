'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCheck } from 'lucide-react';
import { EmptyState, PageHeader } from '@/components/shared/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { cn } from '@/lib/utils';
import { customerService } from '@/services/customer';
import { formatDayTime } from '@/utils/format';

const EMAIL_TONE = { SENT: 'bg-ok/12 text-ok', FAILED: 'bg-destructive/10 text-destructive', SKIPPED: 'bg-muted text-muted-foreground' } as const;
const EMAIL_LABEL = { SENT: 'Sent', FAILED: 'Failed', SKIPPED: 'Not sent (email is not set up)' } as const;

export default function NotificationsPage() {
  const client = useQueryClient();
  const notifications = useLiveQuery(['notifications'], customerService.notifications);
  const emails = useLiveQuery(['emails'], customerService.emails);
  const refresh = () => client.invalidateQueries({ queryKey: ['notifications'] });
  const markRead = useMutation({ mutationFn: customerService.markRead, onSuccess: refresh });
  const markAll = useMutation({ mutationFn: customerService.markAllRead, onSuccess: refresh });
  const unread = notifications.data?.meta.unread ?? 0;

  return (
    <>
      <PageHeader title="Notifications" description="Updates about your repairs, here and by email."
        actions={<Button variant="outline" size="sm" disabled={unread === 0} onClick={() => markAll.mutate()}><CheckCheck className="size-4" aria-hidden />Mark all as read</Button>} />
      <Tabs defaultValue="app">
        <TabsList>
          <TabsTrigger value="app">In the app{unread > 0 && <Badge className="ml-2 bg-signal text-white">{unread}</Badge>}</TabsTrigger>
          <TabsTrigger value="email">Email history</TabsTrigger>
        </TabsList>

        <TabsContent value="app" className="mt-4">
          {notifications.data?.data.length === 0 && <EmptyState title="Nothing yet" hint="We will tell you when your car is received, delayed, or ready." />}
          <ul className="divide-y rounded-lg border bg-card">
            {notifications.data?.data.map((n) => (
              <li key={n.id}>
                <button type="button" className={cn('block w-full px-4 py-3.5 text-left hover:bg-muted/50', !n.readAt && 'bg-signal/5')} onClick={() => !n.readAt && markRead.mutate(n.id)}>
                  <span className="flex items-center gap-2 font-medium">{!n.readAt && <span className="size-2 rounded-full bg-signal" aria-label="Unread" />}{n.title}</span>
                  <span className="mt-0.5 block text-sm text-muted-foreground">{n.body}</span>
                  <span className="num mt-1 block text-xs text-muted-foreground">{formatDayTime(n.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        </TabsContent>

        <TabsContent value="email" className="mt-4">
          {emails.data?.length === 0 && <EmptyState title="No emails yet" />}
          <ul className="divide-y rounded-lg border bg-card">
            {emails.data?.map((email) => (
              <li key={email.id} className="px-4 py-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">{email.subject}</p>
                  <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', EMAIL_TONE[email.status])}>{EMAIL_LABEL[email.status]}</span>
                </div>
                <p className="mt-0.5 text-sm text-muted-foreground">To {email.toAddress}: {email.body}</p>
                <p className="num mt-1 text-xs text-muted-foreground">{formatDayTime(email.createdAt)}</p>
              </li>
            ))}
          </ul>
        </TabsContent>
      </Tabs>
    </>
  );
}
