/** The 11 languages LaneOS supports. One list, used by signup, settings, the assistant and notifications. */
export const LANGUAGES = ['en', 'hi', 'mr', 'bn', 'gu', 'kn', 'ml', 'or', 'pa', 'ta', 'te'] as const;
export type AppLanguage = (typeof LANGUAGES)[number];

/** Turns codes such as "hi-IN" or Sarvam's "od-IN" (Odia) into one of ours. Unknown codes become English. */
export function toAppLanguage(code?: string | null): AppLanguage {
  const short = (code ?? 'en').split('-')[0].toLowerCase();
  const normalised = short === 'od' ? 'or' : short;
  return (LANGUAGES as readonly string[]).includes(normalised) ? (normalised as AppLanguage) : 'en';
}
