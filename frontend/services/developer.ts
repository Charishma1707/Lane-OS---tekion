/** Developer view API (/developer): recorded workflow runs and chats, read only. */
import { api } from '@/lib/api';

export interface RunRow { id: string; trigger: string; status: string; startedAt: string; durationMs: number | null; _count: { logs: number } }
export interface RunStep { id: string; agent: string; step: string; durationMs: number; input: Record<string, unknown> | null; output: Record<string, unknown> | null }
export interface RunDetail extends Omit<RunRow, '_count'> {
  logs: RunStep[];
  complaint: { state: string; messages: { sender: string; kind: string; text: string; createdAt: string }[]; diagnosis: Record<string, unknown> | null } | null;
  appointment: Record<string, unknown> | null;
  disruption: {
    type: string; status: string; payload: unknown; createdAt: string; resolvedAt: string | null;
    approvals: { id: string; kind: string; status: string; title: string; createdAt: string; decidedAt: string | null; decidedBy: { name: string } | null }[];
  } | null;
}

/** One stage of a chat turn, as the debug panel lists it. */
export interface PipelineItem { label: string; detail: string; state: 'done' | 'skipped' | 'failed'; ms?: number }
export interface DebugChatRow {
  id: string; title: string; state: string; category: string | null; lastActivityAt: string; messageCount: number;
  vehicle: { make: string; model: string; registrationNo: string };
}
export interface DebugChat {
  id: string; state: string; category: string | null; vehicle: DebugChatRow['vehicle'];
  messages: { sender: string; kind: string; text: string; createdAt: string; pipeline: PipelineItem[] | null; durationMs: number | null }[];
  scheduling: { runId: string; startedAt: string; items: PipelineItem[] }[];
}

export const developerService = {
  runs: (trigger?: string) => api.get<RunRow[]>(`/developer/runs?take=60${trigger ? `&trigger=${trigger}` : ''}`),
  run: (id: string) => api.get<RunDetail>(`/developer/runs/${id}`),
  chats: () => api.get<DebugChatRow[]>('/developer/chats'),
  chat: (id: string) => api.get<DebugChat>(`/developer/chats/${id}`),
};
