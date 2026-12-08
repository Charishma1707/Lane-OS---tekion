'use client';

import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Link from 'next/link';
import { workflowLabel } from '@/components/developer/workflows';
import { PageHeader } from '@/components/shared/PageHeader';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { dealerService } from '@/services/dealer';
import { reminderService } from '@/services/reminders';
import { formatDay, formatInr, humanize } from '@/utils/format';

const NONE = 'Not yet recorded';
const sec = (v: number | null) => (v == null ? NONE : `${v} s`);
const mins = (v: number | null) => (v == null ? NONE : `${v} min`);
const pct = (v: number | null) => (v == null ? NONE : `${Math.round(v * 100)}%`);

function Chart({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border bg-card p-4">
      <h2 className="mb-3 text-base font-semibold">{title}</h2>
      <div className="h-56">{children}</div>
    </section>
  );
}

function Tile({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="num mt-1 text-2xl font-semibold">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export default function AnalyticsPage() {
  const kpis = useLiveQuery(['kpis'], () => dealerService.kpis(30));
  const reminders = useLiveQuery(['reminders'], () => reminderService.overview('en'), false);
  const data = kpis.data;
  const series = (data?.series ?? []).map((p) => ({ ...p, label: formatDay(p.date), utilPct: Math.round(p.technicianUtil * 100) }));

  return (
    <>
      <PageHeader title="Analytics" description="The last 30 days, worked out from what actually happened: visits, automated runs, disruptions and approvals. Nothing here is estimated or sample data." />
      {reminders.data && (
        <Link href="/admin/revenue" className="mb-6 flex flex-wrap items-baseline justify-between gap-3 rounded-lg border border-primary/40 bg-primary/5 p-4 transition-colors hover:bg-primary/10">
          <span>
            <span className="block text-base font-semibold">Service reminders</span>
            <span className="text-sm text-muted-foreground">{reminders.data.totals.open} services due on customers&apos; cars, {reminders.data.totals.booked} booked from reminders</span>
          </span>
          <span className="num text-2xl font-semibold">{formatInr(reminders.data.totals.openValueInr)}<span className="ml-1 text-sm font-normal text-muted-foreground">waiting to be booked</span></span>
        </Link>
      )}
      {!data && <Skeleton className="h-96 w-full" />}
      {data && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Tile label="Disruptions" value={data.totals.disruptions} hint={`${data.totals.disruptionsWithoutStaff} settled with no staff action, ${data.totals.disruptionsOpen} still open`} />
            <Tile label="Time to settle a disruption" value={mins(data.averages.minutesToSettleDisruption)} hint="From the event to the visit having its new plan" />
            <Tile label="Approvals per disruption" value={data.averages.approvalsPerDisruption ?? NONE} hint={`${data.totals.approvals} approvals raised, ${data.totals.approvalsDecided} decided`} />
            <Tile label="Technician utilisation" value={pct(data.averages.technicianUtil)} hint="Booked minutes over shift minutes, daily average" />
            <Tile label="Time to book" value={sec(data.averages.bookingSec)} hint="Average length of a booking run" />
            <Tile label="Time to re-plan a visit" value={sec(data.averages.replanSec)} hint={`${data.totals.replans} re-plans`} />
            <Tile label="Time to find a part" value={sec(data.averages.partsAgentSec)} hint="Average parts-finding run" />
            <Tile label="Time for an approval" value={mins(data.averages.approvalMinutes)} hint="From raised to decided" />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Chart title="Appointments and technician utilisation per day">
              <ResponsiveContainer>
                <BarChart data={series}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="label" tick={{ fontSize: 11 }} interval={4} /><YAxis tick={{ fontSize: 11 }} /><Tooltip /><Legend />
                  <Bar dataKey="appointments" name="Appointments" fill="var(--chart-1)" radius={[2, 2, 0, 0]} />
                  <Bar dataKey="utilPct" name="Utilisation %" fill="var(--chart-2)" radius={[2, 2, 0, 0]} /></BarChart>
              </ResponsiveContainer>
            </Chart>
            <Chart title="Disruptions, re-plans and approvals per day">
              <ResponsiveContainer>
                <BarChart data={series}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="label" tick={{ fontSize: 11 }} interval={4} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} /><Tooltip /><Legend />
                  <Bar dataKey="disruptions" name="Disruptions" fill="var(--chart-3)" radius={[2, 2, 0, 0]} />
                  <Bar dataKey="replans" name="Re-plans" fill="var(--chart-1)" radius={[2, 2, 0, 0]} />
                  <Bar dataKey="approvals" name="Approvals" fill="var(--chart-4)" radius={[2, 2, 0, 0]} /></BarChart>
              </ResponsiveContainer>
            </Chart>
            <Chart title="Seconds to book and to re-plan (days with runs)">
              <ResponsiveContainer>
                <LineChart data={series}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="label" tick={{ fontSize: 11 }} interval={4} /><YAxis tick={{ fontSize: 11 }} /><Tooltip /><Legend />
                  <Line type="monotone" dataKey="bookingSec" name="Booking" stroke="var(--chart-1)" strokeWidth={2} connectNulls />
                  <Line type="monotone" dataKey="replanSec" name="Re-plan" stroke="var(--chart-2)" strokeWidth={2} connectNulls /></LineChart>
              </ResponsiveContainer>
            </Chart>
            <section className="rounded-lg border bg-card p-4">
              <h2 className="mb-3 text-base font-semibold">Why visits were re-planned</h2>
              {data.replanReasons.length === 0 ? <p className="text-sm text-muted-foreground">No visit has been re-planned in this period.</p> : (
                <ul className="space-y-1.5 text-sm">
                  {data.replanReasons.map((r) => <li key={r.why} className="flex justify-between gap-3"><span>{workflowLabel(`REPLAN:${r.why}`).replace('Re-plan: ', '')}</span><span className="num font-medium">{r.count}</span></li>)}
                </ul>
              )}
              {data.disruptionTypes.length > 0 && (
                <p className="mt-3 text-xs text-muted-foreground">Disruptions by kind: {data.disruptionTypes.map((d) => `${humanize(d.type)} ${d.count}`).join(', ')}</p>
              )}
            </section>
          </div>

          <section aria-labelledby="runs">
            <h2 id="runs" className="mb-1 text-xl font-semibold">Automated runs</h2>
            <p className="mb-3 max-w-2xl text-sm text-muted-foreground">Every run is recorded when it happens. Open the developer view to see each one step by step.</p>
            <div className="overflow-x-auto rounded-lg border bg-card">
              <Table>
                <TableHeader><TableRow><TableHead>Workflow</TableHead><TableHead className="text-right">Runs</TableHead><TableHead className="text-right">Failed</TableHead><TableHead className="text-right">Average time</TableHead></TableRow></TableHeader>
                <TableBody>
                  {data.workflows.map((w) => (
                    <TableRow key={w.workflow}>
                      <TableCell className="font-medium">{workflowLabel(w.workflow)}</TableCell>
                      <TableCell className="num text-right">{w.runs}</TableCell>
                      <TableCell className="num text-right">{w.failed}</TableCell>
                      <TableCell className="num text-right">{sec(w.avgSec)}</TableCell>
                    </TableRow>
                  ))}
                  {data.workflows.length === 0 && <TableRow><TableCell colSpan={4} className="text-muted-foreground">Nothing has run in this period.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
