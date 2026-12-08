import type { LogStep } from '../types/ai';
import { traceData } from '../utils/traceClean';
import type { WorkflowRepository } from '../repositories/workflow.repository';

export type RunRecorder = Pick<WorkflowRepository, 'createRun'>;

/** Records a one-step workflow for the developer view. A failure to record never fails the person's request. */
export async function recordSingleStep(runs: RunRecorder | undefined, trigger: string, step: LogStep) {
  try {
    await runs?.createRun({ trigger, status: 'COMPLETED', totalMs: step.durationMs, steps: [{ ...step, input: traceData(step.input), output: traceData(step.output) }] });
  } catch (error) {
    console.error(`Could not record a ${trigger} run:`, (error as Error).message);
  }
}
