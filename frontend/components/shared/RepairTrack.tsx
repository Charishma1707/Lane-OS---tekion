'use client';

import { motion } from 'framer-motion';
import { Car, ClipboardCheck, KeyRound, Search, Stethoscope, Wrench } from 'lucide-react';
import { useT } from '@/lib/i18n/I18nProvider';
import { cn } from '@/lib/utils';
import type { RepairStage } from '@/types';

const STAGES: { stage: RepairStage; icon: typeof Car }[] = [
  { stage: 'VEHICLE_RECEIVED', icon: Car },
  { stage: 'INSPECTION_STARTED', icon: Search },
  { stage: 'DIAGNOSIS_COMPLETE', icon: Stethoscope },
  { stage: 'REPAIR_IN_PROGRESS', icon: Wrench },
  { stage: 'QUALITY_CHECK', icon: ClipboardCheck },
  { stage: 'VEHICLE_READY', icon: KeyRound },
];
/** The waiting stages sit on the diagnosis stop, so the lane never moves backwards. */
const STOP_OF: Record<RepairStage, number> = {
  VEHICLE_RECEIVED: 0, INSPECTION_STARTED: 1, DIAGNOSIS_COMPLETE: 2, WAITING_FOR_PARTS: 2, WAITING_FOR_APPROVAL: 2,
  REPAIR_IN_PROGRESS: 3, QUALITY_CHECK: 4, VEHICLE_READY: 5, DELIVERED: 5,
};

/**
 * The repair as a lane: a line with five stops and a marker that slides to the current stop.
 * The slide is the one animation here, and it only plays when the stage actually changes.
 */
export function RepairTrack({ stage, className }: { stage: RepairStage | null; className?: string }) {
  const t = useT();
  const current = stage ? STOP_OF[stage] : -1;
  const waiting = stage === 'WAITING_FOR_PARTS' || stage === 'WAITING_FOR_APPROVAL';
  const progress = current < 0 ? 0 : (current / (STAGES.length - 1)) * 100;

  return (
    <div className={cn('relative px-2 pb-1 pt-6', className)} role="list" aria-label={t('track.title')}>
      <div className="absolute left-6 right-6 top-[2.15rem] h-[3px] rounded bg-border" aria-hidden />
      <motion.div
        className="absolute left-6 top-[2.15rem] h-[3px] rounded bg-primary"
        initial={false}
        animate={{ width: `calc((100% - 3rem) * ${progress / 100})` }}
        transition={{ type: 'spring', stiffness: 90, damping: 18 }}
        aria-hidden
      />
      <ol className="relative grid grid-cols-6">
        {STAGES.map(({ stage: key, icon: Icon }, index) => {
          const label = waiting && index === current ? t(`track.${stage}`) : t(`track.${key}`);
          const done = index < current;
          const active = index === current;
          return (
            <li key={key} className="flex flex-col items-center gap-2 text-center" role="listitem" aria-current={active ? 'step' : undefined}>
              <span
                className={cn(
                  'grid size-9 place-items-center rounded-full border-2 bg-card transition-colors',
                  done && 'border-primary bg-primary text-primary-foreground',
                  active && 'border-signal bg-signal text-white shadow-[0_0_0_5px_rgba(242,106,27,0.18)]',
                  !done && !active && 'border-input text-muted-foreground',
                )}
              >
                <Icon className="size-4" aria-hidden />
              </span>
              <span className={cn('max-w-[5.5rem] text-xs leading-tight', active ? 'font-semibold text-foreground' : 'text-muted-foreground max-[480px]:sr-only')}>
                {label}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
