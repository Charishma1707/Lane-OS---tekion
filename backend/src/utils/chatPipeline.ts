/**
 * Turns the steps recorded for one chat turn into the checklist the developer debug panel shows:
 * message received, intent, symptoms, documents found, classification, confidence, interview decision,
 * diagnosis, recommended service. Read only; developer and admin screens only, never shown to customers.
 *
 * Turns recorded before a step reported its details still show, using that step's one-line summary.
 */
export interface StepRow { agent: string; step: string; durationMs: number; input: unknown; output: unknown }
export interface PipelineItem { label: string; detail: string; state: 'done' | 'skipped' | 'failed'; ms?: number }

type Data = Record<string, unknown>;
const data = (value: unknown): Data => (value && typeof value === 'object' ? value as Data : {});
const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** "(gemini)" at the end of a summary says who answered: the model or the backup rules. */
const answeredBy = (summary: string) => /\(([\w-]+)\)\.?$/.exec(summary)?.[1];

/** The checklist for one chat turn, in pipeline order. */
export function turnPipeline(steps: StepRow[]): PipelineItem[] {
  const find = (name: string) => steps.find((s) => s.step === name);
  const out = (name: string) => data(find(name)?.output);
  const items: PipelineItem[] = [];
  const add = (name: string, label: string, detail: string, state: PipelineItem['state'] = 'done') =>
    items.push({ label, detail, state, ms: find(name)?.durationMs });

  const received = find('received');
  if (received) {
    const input = data(received.input);
    const photos = Number(input.photos ?? 0);
    const parts = [input.message ? `"${text(input.message)}"` : 'No text', photos ? `${photos} photo${photos > 1 ? 's' : ''}` : '', input.voiceNote ? 'voice note' : ''];
    add('received', 'Message received', parts.filter(Boolean).join(', '));
  }

  const voice = find('speech_to_text');
  if (voice) {
    const summary = text(out('speech_to_text').summary);
    add('speech_to_text', 'Voice to text', summary, /fail/i.test(summary) ? 'failed' : 'done');
  }

  const look = text(out('look').summary);
  if (find('look') && look !== 'No new photos.') add('look', 'Photo check', look);

  const understand = out('understand');
  if (find('understand')) {
    const summary = text(understand.summary);
    const by = answeredBy(summary);
    add('understand', 'Intent detection', understand.intent ? `${text(understand.intent)}${by ? ` (${by})` : ''}` : summary);
    if (understand.symptoms) {
      const known = Object.entries(data(understand.symptoms)).filter(([key]) => !key.startsWith('_'));
      add('understand', 'Symptom extraction', known.length ? known.map(([k, v]) => `${k}: ${String(v)}`).join('; ') : 'Nothing new', known.length ? 'done' : 'skipped');
    }
    if (Array.isArray(understand.documents)) {
      const titles = understand.documents.map(String);
      add('understand', 'Knowledge documents retrieved', titles.length ? `${titles.length}: ${titles.join(', ')}` : 'None found', titles.length ? 'done' : 'skipped');
    }
  }

  const assess = out('assess');
  if (find('assess')) {
    add('assess', 'Complaint classification', assess.fault ? text(assess.fault) : text(assess.summary), assess.fault ? 'done' : 'skipped');
    if (typeof assess.confidence === 'number' && !assess.needsInspection) add('assess', 'Confidence', `${Math.round(assess.confidence * 100)}%`);
  }

  const guard = out('guard');
  if (find('guard')) add('guard', 'Interview decision', interviewDetail(guard));

  const saved = find('saved');
  if (saved) {
    const diagnosis = data(data(saved.output).diagnosis);
    add('saved', 'Diagnosis generated', diagnosis.fault ? `${text(diagnosis.fault)}, ${text(diagnosis.severity)} severity` : 'No diagnosis', diagnosis.fault ? 'done' : 'skipped');
  }
  if (assess.service) add('assess', 'Recommended service', text(assess.service));
  if (saved) add('saved', 'Saved', text(data(saved.output).summary));
  return items;
}

function interviewDetail(guard: Data): string {
  const asked = Number(guard.questionsAsked ?? 0);
  const needed = typeof guard.minimumQuestions === 'number' ? `, at least ${guard.minimumQuestions} needed` : '';
  if (guard.action === 'ASK') return `Question asked: "${text(guard.question)}" (${asked} asked before${needed})`;
  if (guard.action === 'ASK_PHOTO') return `Photo requested: "${text(guard.question)}" (${asked} asked before${needed})`;
  if (guard.action === 'FINISH') return `Enough information: no more questions (${asked} asked)`;
  return text(guard.summary);
}

/** A booking run: each stage with its own summary. */
export function bookingPipeline(steps: StepRow[]): PipelineItem[] {
  return steps.map((s) => {
    const name = s.step.replace(/_/g, ' ');
    return { label: name.charAt(0).toUpperCase() + name.slice(1), detail: text(data(s.output).summary), state: 'done', ms: s.durationMs };
  });
}

/**
 * Which customer message each turn answered, as message index → run id. A turn is recorded just after its messages
 * are saved, with its start counted back from its length, so it belongs to the last customer message saved before
 * the turn ended.
 */
export function attachTurns(messages: { sender: string; createdAt: Date }[], runs: { id: string; startedAt: Date; endedAt?: Date | null }[]): Map<number, string> {
  const attached = new Map<number, string>();
  const end = (run: (typeof runs)[number]) => (run.endedAt ?? run.startedAt).getTime();
  for (const run of [...runs].sort((a, b) => end(a) - end(b))) {
    let index = -1;
    messages.forEach((m, i) => { if (m.sender === 'CUSTOMER' && m.createdAt.getTime() <= end(run)) index = i; });
    if (index >= 0) attached.set(index, run.id);
  }
  return attached;
}
