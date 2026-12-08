'use client';

import { useQuery } from '@tanstack/react-query';
import { Check, Sparkles } from 'lucide-react';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { cn } from '@/lib/utils';
import { visitServices, type PickedService, type ServiceOption } from '@/services/visitServices';
import { formatDuration, formatInr } from '@/utils/format';

interface Props {
  vehicleId?: string;
  diagnosisId?: string;
  value: PickedService[];
  onChange: (next: PickedService[]) => void;
  /** Collapse the full list behind a button (when the visit already has its main service). */
  compact?: boolean;
}

/**
 * Pick services for a visit: suggestions for this car first (already due, or often done together with the main
 * service), then every service the centre offers. All of it comes from the database.
 */
export function ServicePicker({ vehicleId, diagnosisId, value, onChange, compact = false }: Props) {
  const { t, lang } = useI18n();
  const options = useQuery({
    queryKey: ['visit-services', 'options', vehicleId ?? '', diagnosisId ?? '', lang],
    queryFn: () => visitServices.options({ vehicleId, diagnosisId, lang }),
    enabled: Boolean(vehicleId || diagnosisId),
  });
  const data = options.data;
  if (!data) return options.isLoading ? <p className="text-sm text-muted-foreground">{t('pick.loading')}</p> : null;

  const byId = new Map(data.services.map((s) => [s.id, s]));
  const picked = new Set(value.map((v) => v.serviceTypeId));
  const suggested = new Map(data.recommended.map((r) => [r.id, r.why]));
  const toggle = (id: string) => onChange(picked.has(id) ? value.filter((v) => v.serviceTypeId !== id) : [...value, { serviceTypeId: id, ...(suggested.has(id) ? { recommended: true } : {}) }]);
  const rest = data.services.filter((s) => s.id !== data.mainId);
  const categories = [...new Set(rest.map((s) => s.category))];
  const chosen = value.map((v) => byId.get(v.serviceTypeId)).filter((s): s is ServiceOption => Boolean(s));

  const row = (s: ServiceOption, why?: 'DUE' | 'RELATED') => (
    <li key={`${why ?? 'all'}-${s.id}`}>
      <button type="button" role="checkbox" aria-checked={picked.has(s.id)} onClick={() => toggle(s.id)}
        className={cn('flex w-full items-start gap-3 rounded-md border px-3 py-2 text-left text-sm transition-colors', picked.has(s.id) ? 'border-primary bg-primary/5' : 'hover:bg-muted')}>
        <span className={cn('mt-0.5 grid size-4 shrink-0 place-items-center rounded border', picked.has(s.id) && 'border-primary bg-primary text-primary-foreground')}>
          {picked.has(s.id) && <Check className="size-3" aria-hidden />}
        </span>
        <span className="flex-1">
          <span className="font-medium">{s.name}</span>
          {why && <span className="ml-2 rounded-full bg-amber/15 px-2 py-0.5 text-xs">{t(`pick.why.${why}`)}</span>}
          {s.description && <span className="mt-0.5 block text-muted-foreground">{s.description}</span>}
        </span>
        <span className="num shrink-0 text-right text-muted-foreground">{t('pick.from', { price: formatInr(s.priceFromInr) })}<br />{formatDuration(s.durationMin)}</span>
      </button>
    </li>
  );

  const all = (
    <div className="space-y-3">
      {categories.map((category) => (
        <div key={category}>
          <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{category}</h4>
          <ul className="space-y-1.5">{rest.filter((s) => s.category === category).map((s) => row(s))}</ul>
        </div>
      ))}
    </div>
  );

  return (
    <div className="space-y-4">
      {data.recommended.length > 0 && (
        <div>
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><Sparkles className="size-4" aria-hidden />{t('pick.recommended')}</h3>
          <ul className="space-y-1.5">{data.recommended.map((r) => byId.get(r.id) && row(byId.get(r.id)!, r.why))}</ul>
        </div>
      )}
      {compact
        ? <details><summary className="cursor-pointer text-sm font-semibold">{t('pick.more')}</summary><div className="mt-2">{all}</div></details>
        : <div><h3 className="mb-2 text-sm font-semibold">{t('pick.all')}</h3>{all}</div>}
      {chosen.length > 0 && (
        <p className="num rounded-md bg-muted/50 px-3 py-2 text-sm" aria-live="polite">
          {t('pick.total', {
            n: chosen.length,
            time: formatDuration(chosen.reduce((sum, s) => sum + s.durationMin, 0)),
            price: formatInr(chosen.reduce((sum, s) => sum + s.priceFromInr, 0)),
          })}
        </p>
      )}
    </div>
  );
}
