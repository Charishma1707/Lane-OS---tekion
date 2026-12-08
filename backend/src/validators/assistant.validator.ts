import { z } from 'zod';
import { LANGUAGES } from '../config/languages';

const language = z.enum(LANGUAGES).default('en');

/** Earlier turns of the chat, oldest first, so a follow-up ("what may be the problem?") keeps its subject. */
export const historySchema = z
  .array(z.object({ role: z.enum(['customer', 'assistant']), text: z.string().trim().min(1).max(600) }))
  .max(6)
  .default([]);
export type ChatTurn = z.infer<typeof historySchema>[number];

/** The previous reply's `topic`: the chat's subject, so a third follow-up in a row still knows what it is about. */
export const topicSchema = z.string().trim().max(300).default('');

export const askSchema = z.object({ message: z.string().trim().min(2).max(600), language, history: historySchema, topic: topicSchema });
export const speakSchema = z.object({ text: z.string().trim().min(1).max(2000), language });

/** The voice upload is multipart, so its history arrives as a JSON string. Anything unreadable counts as no history. */
export function parseVoiceHistory(raw: unknown): ChatTurn[] {
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const parsed = historySchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

/** The voice upload's topic field. Anything that is not a short text counts as no topic. */
export function parseVoiceTopic(raw: unknown): string {
  const parsed = topicSchema.safeParse(raw ?? '');
  return parsed.success ? parsed.data : '';
}
