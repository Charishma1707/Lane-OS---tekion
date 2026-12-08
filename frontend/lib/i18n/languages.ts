/** The 11 supported languages. `native` is how the language names itself, so people can always find theirs. */
export const LANGUAGES = [
  { code: 'en', name: 'English', native: 'English', browser: 'en-IN' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी', browser: 'hi-IN' },
  { code: 'mr', name: 'Marathi', native: 'मराठी', browser: 'mr-IN' },
  { code: 'bn', name: 'Bengali', native: 'বাংলা', browser: 'bn-IN' },
  { code: 'gu', name: 'Gujarati', native: 'ગુજરાતી', browser: 'gu-IN' },
  { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ', browser: 'kn-IN' },
  { code: 'ml', name: 'Malayalam', native: 'മലയാളം', browser: 'ml-IN' },
  { code: 'or', name: 'Odia', native: 'ଓଡ଼ିଆ', browser: 'or-IN' },
  { code: 'pa', name: 'Punjabi', native: 'ਪੰਜਾਬੀ', browser: 'pa-IN' },
  { code: 'ta', name: 'Tamil', native: 'தமிழ்', browser: 'ta-IN' },
  { code: 'te', name: 'Telugu', native: 'తెలుగు', browser: 'te-IN' },
] as const;

export type LangCode = (typeof LANGUAGES)[number]['code'];
export const DEFAULT_LANG: LangCode = 'en';
/** True for one of the 11 supported language codes. */
export const isLangCode = (value: unknown): value is LangCode => LANGUAGES.some((l) => l.code === value);
/** The browser locale tag for a language (used for speech), en-IN when unknown. */
export const browserTag = (code: LangCode): string => LANGUAGES.find((l) => l.code === code)?.browser ?? 'en-IN';

/** Maps the browser's preferred language ("hi-IN", "ta") to one we support. */
export function detectLanguage(tag?: string): LangCode {
  const short = (tag ?? '').split('-')[0].toLowerCase();
  return isLangCode(short) ? short : DEFAULT_LANG;
}
