import type { ApprovalKind, ApprovalStatus } from '@prisma/client';
import { BadRequestError, NotFoundError } from '../errors/AppError';
import type { ApprovalRepository } from '../repositories/approval.repository';
import type { ObservabilityRepository } from '../repositories/observability.repository';
import type { AuthUser } from '../types/auth';
import { explainApproval } from './approvalExplain';

/**
 * Called after an advisor decides. The booking and disruption workflows register handlers
 * here so an approval resumes the paused agent run (Open/Closed: no edits to this class).
 */
export type ApprovalDecisionHandler = (approval: { id: string; status: ApprovalStatus; disruptionId: string | null; decidedByName: string | null; payload: unknown }) => Promise<void>;

/** The advisor approval queue. A decision is recorded, audited and passed to the registered handlers. */
export class ApprovalService {
  private readonly handlers: ApprovalDecisionHandler[] = [];

  constructor(
    private readonly approvals: ApprovalRepository,
    private readonly audit: ObservabilityRepository,
  ) {}

  onDecision(handler: ApprovalDecisionHandler): void {
    this.handlers.push(handler);
  }

  /** Each item says why it is here and what approving or rejecting will do, so the admin knows what they decide. */
  async list(filter: { status?: ApprovalStatus; kind?: ApprovalKind }) {
    return (await this.approvals.list(filter)).map((row) => ({ ...row, explanation: explainApproval(row) }));
  }

  async decide(actor: AuthUser, id: string, decision: 'APPROVED' | 'REJECTED', comment?: string) {
    const existing = await this.approvals.findById(id);
    if (!existing) throw new NotFoundError('Approval');
    if (existing.status !== 'PENDING') throw new BadRequestError(`Approval already ${existing.status.toLowerCase()}`);

    const updated = await this.approvals.decide(id, decision, actor.id);
    // The audit entry and the workflow handlers are independent, so run them together (each is a slow remote call).
    await Promise.all([
      this.audit.createAuditLog({ userId: actor.id, action: 'APPROVAL_DECIDED', entity: 'Approval', entityId: id, detail: { decision, comment } }),
      ...this.handlers.map((handler) =>
        handler({ id, status: decision, disruptionId: existing.disruptionId, decidedByName: updated.decidedBy?.name ?? null, payload: existing.payload })),
    ]);
    return updated;
  }
}
