import { NotFoundError } from '../errors/AppError';
import type { DeveloperRepository } from '../repositories/developer.repository';
import { attachTurns, bookingPipeline, turnPipeline } from '../utils/chatPipeline';

const CHAT_LIST_SIZE = 40;

/** Everything recorded about workflow runs and chats, for debugging. Read only; developers and admins only. */
export class DeveloperService {
  constructor(private readonly repo: DeveloperRepository) {}

  runs(limit: number, trigger?: string) {
    return this.repo.listRuns(limit, trigger);
  }

  async run(id: string) {
    const run = await this.repo.findRun(id);
    if (!run) throw new NotFoundError('Workflow run');
    const [complaint, appointment] = await Promise.all([
      run.complaintId ? this.repo.complaintContext(run.complaintId) : null,
      run.appointmentId ? this.repo.appointmentContext(run.appointmentId) : null,
    ]);
    return { ...run, complaint, appointment };
  }

  /** All customers' chats, most recently active first. */
  async chats() {
    const rows = await this.repo.recentChats(CHAT_LIST_SIZE);
    return rows
      .map((c) => ({
        id: c.id,
        title: c.text.length > 80 ? `${c.text.slice(0, 80).trimEnd()}…` : c.text,
        state: c.state,
        category: c.category,
        vehicle: c.vehicle,
        lastActivityAt: (c.messages[0]?.createdAt ?? c.createdAt).toISOString(),
        messageCount: c._count.messages,
      }))
      // A complaint that never became a chat has nothing to show, so it goes last.
      .sort((a, b) => Number(b.messageCount > 0) - Number(a.messageCount > 0) || b.lastActivityAt.localeCompare(a.lastActivityAt));
  }

  /**
   * One chat as the customer saw it, with the pipeline of each turn under the message that started it,
   * then the scheduling stages of the visit it led to.
   */
  async chat(id: string) {
    const chat = await this.repo.chatDetail(id);
    if (!chat) throw new NotFoundError('Chat');
    const appointmentId = chat.diagnosis?.appointment?.id;
    const [runs, bookings] = await Promise.all([
      this.repo.chatRuns(id),
      appointmentId ? this.repo.appointmentRuns(appointmentId) : [],
    ]);
    const turns = attachTurns(chat.messages, runs);
    const byId = new Map(runs.map((r) => [r.id, r]));
    return {
      id: chat.id, state: chat.state, category: chat.category, vehicle: chat.vehicle,
      messages: chat.messages.map((m, index) => {
        const run = byId.get(turns.get(index) ?? '');
        return { ...m, createdAt: m.createdAt.toISOString(), pipeline: run ? turnPipeline(run.logs) : null, durationMs: run?.durationMs ?? null };
      }),
      scheduling: bookings.map((r) => ({ runId: r.id, startedAt: r.startedAt.toISOString(), items: bookingPipeline(r.logs) })),
    };
  }
}
