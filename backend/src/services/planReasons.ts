/**
 * Why this technician and this time, as plain facts the interface can put into words in any language.
 * A reason is only reported when it is true for the appointment. When the choice of technician was left to the
 * scheduler it also weighed the customer's language, ratings and workload; otherwise it took the earliest opening.
 * Experience is shown as a fact, not as why anyone won.
 */
interface TechnicianRow {
  name: string;
  skills: string[];
  experienceYears: number;
  languages: string[];
}

interface StoredPlan {
  solver?: { status?: string } | null;
  event?: string;
  chosenPart?: { sourceKind?: string } | null;
  preferences?: boolean;
}

export interface PlanReasons {
  technician: { name: string; trained: boolean; experienceYears: number; languages: string[] } | null;
  scheduled: boolean; // placed by the scheduler, so "free for the visit" and "first opening" hold
  changed: boolean; // re-planned after something changed on the day
  waitsForPart: boolean;
  weighed: boolean; // language, ratings and workload were part of the choice
  speaksPreferred: boolean; // ...and this technician speaks the customer's language
}

/** The reasons that hold for this appointment's technician and time. */
export function planReasons(
  technician: TechnicianRow | null | undefined, requiredSkill: string, stored: unknown, preferredLanguage?: string,
): PlanReasons {
  const plan = (stored ?? {}) as StoredPlan;
  const changed = Boolean(plan.event && plan.event !== 'BOOKING');
  const weighed = Boolean(plan.preferences) && !changed;
  return {
    technician: technician
      ? { name: technician.name, trained: technician.skills.includes(requiredSkill), experienceYears: technician.experienceYears, languages: technician.languages }
      : null,
    scheduled: Boolean(plan.solver),
    changed,
    waitsForPart: Boolean(plan.chosenPart?.sourceKind && plan.chosenPart.sourceKind !== 'OWN_STORE'),
    weighed,
    speaksPreferred: weighed && Boolean(preferredLanguage && technician?.languages.includes(preferredLanguage)),
  };
}

/** What the browser gets instead of the stored plan: only whether (and why) it was changed. */
export function publicPlan(stored: unknown): { event: string } | null {
  const event = (stored as StoredPlan | null)?.event;
  return event ? { event } : null;
}
