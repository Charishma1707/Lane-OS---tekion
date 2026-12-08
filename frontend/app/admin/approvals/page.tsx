'use client';

import { ApprovalCard } from '@/components/dealer/ApprovalCard';
import { EmptyState, PageHeader } from '@/components/shared/PageHeader';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { dealerService } from '@/services/dealer';

export default function ApprovalsPage() {
  const pending = useLiveQuery(['approvals', 'PENDING'], () => dealerService.approvals('PENDING'));
  const approved = useLiveQuery(['approvals', 'APPROVED'], () => dealerService.approvals('APPROVED'), false);
  const rejected = useLiveQuery(['approvals', 'REJECTED'], () => dealerService.approvals('REJECTED'), false);

  return (
    <>
      <PageHeader title="Approval queue" description="Decisions the system will not make on its own. Each card says why it is here and what each button does." />
      <details className="mb-4 rounded-lg border bg-card p-4 text-sm">
        <summary className="cursor-pointer font-medium">When does something come here?</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li><span className="font-medium">Part transfer</span>: a part was reported late and another warehouse can deliver it sooner, but it costs more than the system may spend alone. Approving reserves it there and re-plans the repair; rejecting keeps the late order.</li>
          <li><span className="font-medium">Escalation, no free time</span>: a visit had to move (late or delayed part, bay maintenance, technician leave, an added service) and no technician and bay are free in the next seven days. Someone has to call the customer.</li>
          <li><span className="font-medium">Escalation, new day needed</span>: a late part now arrives after a visit that has not started, so a new day must be agreed with the customer.</li>
          <li><span className="font-medium">A new plan after a problem</span>: when a re-plan uses a safety part, takes stock from another centre, spends above the limit or is not sure enough. Approving applies the new times and tells the customer.</li>
        </ul>
        <p className="mt-2 text-muted-foreground">Only real events put items here; nothing is sample data. Every decision is saved with your name in the event log, and the full run behind it is in the developer view.</p>
      </details>
      <Tabs defaultValue="pending">
        <TabsList>
          <TabsTrigger value="pending">Waiting ({pending.data?.length ?? 0})</TabsTrigger>
          <TabsTrigger value="approved">Approved</TabsTrigger>
          <TabsTrigger value="rejected">Rejected</TabsTrigger>
        </TabsList>
        {([['pending', pending.data], ['approved', approved.data], ['rejected', rejected.data]] as const).map(([value, items]) => (
          <TabsContent key={value} value={value} className="mt-4 space-y-4">
            {items?.length === 0 && <EmptyState title={value === 'pending' ? 'Nothing is waiting on you' : 'Nothing here yet'} hint={value === 'pending' ? 'Items arrive here only from real events, such as a late part that needs a costlier source or a visit with no free time for a week.' : undefined} />}
            {items?.map((approval) => <ApprovalCard key={approval.id} approval={approval} />)}
          </TabsContent>
        ))}
      </Tabs>
    </>
  );
}
