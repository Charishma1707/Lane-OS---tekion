export type Translate = (text: string, language: string) => Promise<string>;

const TRANSLATE_TIMEOUT_MS = 6000;

/** Translates all the texts, or returns them all in English: a message is never half translated and never blocked. */
export async function translateOrKeep(texts: string[], language: string, translate?: Translate): Promise<string[]> {
  if (language === 'en' || !translate) return texts;
  let timer: NodeJS.Timeout | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), TRANSLATE_TIMEOUT_MS); });
    return await Promise.race([Promise.all(texts.map((text) => translate(text, language))), timeout]);
  } catch {
    return texts;
  } finally {
    clearTimeout(timer);
  }
}
