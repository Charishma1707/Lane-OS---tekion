import { CountUp } from '@/components/motion/CountUp';
import type { DashboardSummary } from '@/types';

interface Kpi { label: string; value: string; detail: string }

function build(s: DashboardSummary): Kpi[] {
  const a = s.appointmentsToday;
  return [
    { label: 'Appointments today', value: String(a.total), detail: `${a.confirmed} confirmed, ${a.inProgress} in progress, ${a.pending} pending` },
    { label: 'Bays in use', value: `${s.bays.occupied}/${s.bays.total}`, detail: `${s.bays.occupancyPercent}% occupied` },
    { label: 'Technician load', value: `${s.technicians.averageUtilizationPercent}%`, detail: `${s.technicians.onShift} of ${s.technicians.total} on shift` },
    { label: 'Parts in stock', value: `${s.parts.availabilityPercent}%`, detail: `${s.parts.lowStockItems} items low` },
    { label: 'Delayed jobs', value: String(a.delayed), detail: `${s.walkInsToday} walk-ins today` },
  ];
}

/** One bordered strip with hairline separators, so the numbers read as a single instrument panel. */
export function KpiStrip({ summary }: { summary: DashboardSummary }) {
  return (
    <dl className="grid grid-cols-2 divide-x divide-y overflow-hidden rounded-2xl border bg-card shadow-soft sm:grid-cols-3 lg:grid-cols-5 lg:divide-y-0">
      {build(summary).map((kpi) => (
        <div key={kpi.label} className="px-4 py-3.5 transition-colors hover:bg-accent/40">
          <dt className="text-sm text-muted-foreground">{kpi.label}</dt>
          <dd className="num mt-0.5 text-3xl font-semibold" style={{ fontFamily: 'var(--font-display)', fontStretch: '112%' }}><CountUp value={kpi.value} /></dd>
          <dd className="mt-0.5 text-xs text-muted-foreground">{kpi.detail}</dd>
        </div>
      ))}
    </dl>
  );
}
