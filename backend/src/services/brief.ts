import { INSPECTION_FAULT } from '../config/serviceCatalog';

/**
 * The technician's one-page brief for a job. Built from what the diagnosis and the interview already know,
 * so the technician reads a summary instead of one long block of text.
 */
export interface BriefInput {
  fault: string; confidence: number; severity: string; explanation: string;
  alternatives: { fault: string; probability: number }[] | null;
  context: Record<string, unknown> | null; safetyWarning: string | null;
  complaintText: string; transcript: string | null; customerNote: string | null; photoCount: number;
  parts: { name: string; quantity: number; safetyCritical: boolean }[];
  procedure: { snippet: string }[];
  vehicle: { make: string; model: string; year: number; odometerKm: number };
}

export const FACT_ORDER = ['symptom', 'where', 'onset', 'frequency', 'conditions', 'warningLights', 'smellsLeaks', 'recentWork'] as const;

export interface Brief {
  summary: string;
  likelyCauses: { fault: string; probability: number }[];
  facts: { key: string; value: string }[];
  unknown: string[]; // facts the interview could not get: worth asking the customer at the desk
  firstChecks: string[];
  safetyNotes: string[];
  photoCount: number;
}

const clean = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** Numbered steps from a repair manual snippet ("1. Lift the vehicle"), in order. */
export function stepsFrom(snippets: { snippet: string }[], max = 4): string[] {
  const steps: string[] = [];
  for (const { snippet } of snippets) {
    for (const line of snippet.split('\n')) {
      const match = line.trim().match(/^\d+[.)]\s+(.*\S)/);
      if (match && !steps.includes(match[1])) steps.push(match[1]);
    }
  }
  return steps.slice(0, max);
}

/** The brief for one job: summary, likely causes, what the customer said and did not say, first checks and safety notes. */
export function buildBrief(input: BriefInput): Brief {
  const complaint = input.complaintText.trim().replace(/[.\s]+$/, '');
  const facts = FACT_ORDER.map((key) => ({ key, value: clean(input.context?.[key]) || (key === 'symptom' ? complaint.slice(0, 200) : '') })).filter((f) => f.value);
  const known = new Set(facts.map((f) => f.key));
  const unknown = FACT_ORDER.filter((k) => !known.has(k) && k !== 'where' && k !== 'recentWork');
  const inspection = input.fault === INSPECTION_FAULT; // nothing was named, so there is no likelihood to show
  const likelyCauses = inspection ? [] : [
    { fault: input.fault, probability: Number(input.confidence.toFixed(2)) },
    ...(input.alternatives ?? []).slice(0, 2).map((a) => ({ fault: a.fault, probability: Number(a.probability.toFixed(2)) })),
  ];
  const symptom = (clean(input.context?.symptom) || complaint.slice(0, 120)).replace(/[.\s]+$/, '');
  const when = clean(input.context?.onset);
  const summary = `${input.vehicle.year} ${input.vehicle.make} ${input.vehicle.model} (${input.vehicle.odometerKm.toLocaleString('en-IN')} km): `
    + `${inspection ? 'needs inspection to find the cause' : `${input.fault} is the most likely cause (${Math.round(input.confidence * 100)}% sure)`}. `
    + `Customer reports: ${symptom}${when ? `, ${when}` : ''}.`;
  const safetyNotes = [
    ...(input.safetyWarning ? [input.safetyWarning] : []),
    ...input.parts.filter((p) => p.safetyCritical).map((p) => `${p.name} is a safety-critical part`),
  ];
  return { summary, likelyCauses, facts, unknown, firstChecks: stepsFrom(input.procedure), safetyNotes, photoCount: input.photoCount };
}
