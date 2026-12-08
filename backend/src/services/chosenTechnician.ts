import type { TwinJob, TwinSnapshot } from '../types/ai';

/**
 * Limits one job to one technician without changing the scheduler: the job asks for a skill that only this
 * technician is given. Everyone else's jobs and skills stay as they are.
 */
export function restrictTo(snapshot: TwinSnapshot, job: TwinJob, technicianId: string): { snapshot: TwinSnapshot; job: TwinJob } {
  const only = `ONLY:${technicianId}`;
  return {
    job: { ...job, skill: only },
    snapshot: { ...snapshot, technicians: snapshot.technicians.map((t) => (t.id === technicianId ? { ...t, skills: [...t.skills, only] } : t)) },
  };
}
