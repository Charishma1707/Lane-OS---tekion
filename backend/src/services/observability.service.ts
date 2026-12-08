import { NotFoundError } from '../errors/AppError';
import type { ObservabilityRepository } from '../repositories/observability.repository';

/** Agent monitor and audit trail for the dealer portal. */
export class ObservabilityService {
  constructor(private readonly repo: ObservabilityRepository) {}

  listRuns(limit = 50) {
    return this.repo.listAgentRuns(limit);
  }

  async getRun(id: string) {
    const run = await this.repo.findAgentRun(id);
    if (!run) throw new NotFoundError('Agent run');
    return run;
  }

  auditLogs(limit = 100) {
    return this.repo.listAuditLogs(limit);
  }
}
