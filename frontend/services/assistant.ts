/** Assistant API (/assistant): typed and spoken questions, and text to speech. */
import { api } from '@/lib/api';

import type { LangCode } from '@/lib/i18n/languages';

export type AssistantLang = LangCode;

export interface AssistantReply {
  intent?: 'QUESTION' | 'COMPLAINT' | 'BOOKING' | 'STATUS' | 'OTHER';
  answer: string;
  answerEnglish: string;
  language: AssistantLang;
  translated: boolean;
  mode: 'llm' | 'extractive' | 'none' | 'route';
  confident: boolean;
  citations: { n: number; title: string; heading: string; source: string; system: string }[];
  suggestions: string[];
  actions: { type: 'navigate'; label: string; href: string }[];
  /** Red flag found in the customer's words (oil, brakes, overheating, fire, steering); the advice leads the answer. */
  safety?: string | null;
  /** The chat's subject in the customer's words (English); sent back with the next message. */
  topic?: string;
}
export interface SpokenAudio { audioBase64: string; mimeType: string; engine: string }
/** An earlier turn of the chat. Assistant turns are sent in English, as the AI service reads them. */
export interface ChatTurn { role: 'customer' | 'assistant'; text: string }

export const assistantService = {
  /** `history`: the earlier turns, oldest first, so a follow-up ("what may be the problem?") keeps its subject.
   *  `topic`: the previous reply's topic, which keeps the subject once the message that named it is out of `history`. */
  ask: (message: string, language: AssistantLang, history: ChatTurn[] = [], topic = '') =>
    api.post<AssistantReply>('/assistant/ask', { message, language, history, topic }),
  /** Voice question: the server transcribes, finds the language, and answers in it. */
  askByVoice: (audio: Blob, language?: AssistantLang, history: ChatTurn[] = [], topic = '') => {
    const form = new FormData();
    form.append('file', audio, 'question.webm');
    if (language) form.append('language', language);
    if (history.length) form.append('history', JSON.stringify(history));
    if (topic) form.append('topic', topic);
    return api.post<AssistantReply & { transcript: string }>('/assistant/voice', form);
  },
  speak: (text: string, language: AssistantLang) => api.post<SpokenAudio>('/assistant/speak', { text, language }),
};
