import type { AppLanguage } from '../config/languages';

/** Shape of the AI service's /v1/assistant/ask reply, passed through to the app. */
/** OTHER: not about the car (insults, small talk). It gets a polite reply only. */
export type ChatIntent = 'QUESTION' | 'COMPLAINT' | 'BOOKING' | 'STATUS' | 'OTHER';

export interface AssistantReply {
  intent?: ChatIntent;
  answer: string; // in the user's language when translation worked
  answerEnglish: string;
  language: AppLanguage;
  translated: boolean;
  mode: 'llm' | 'extractive' | 'none' | 'route';
  confident: boolean;
  citations: { n: number; title: string; heading: string; source: string; system: string }[];
  suggestions: string[];
  actions: { type: 'navigate'; label: string; href: string }[];
  /** Red flag found in the customer's words (oil, brakes, overheating, fire, steering); the advice leads the answer. */
  safety?: string | null;
  /** The chat's subject in the customer's words (English); the website sends it back with the next message. */
  topic?: string;
}
