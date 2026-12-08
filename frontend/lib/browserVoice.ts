/** Helpers for the fallback voice: the one built into the person's browser, used only when the server voice is unavailable. */

const NATURAL = /natural|neural|online|enhanced|premium|google|siri|samantha|aria|jenny|heera|swara/i;
const ROBOTIC = /espeak|compact|festival|flite/i;

const base = (tag: string) => tag.replace('_', '-').split('-')[0].toLowerCase();

/** The most human-sounding installed voice for a language tag such as "en-IN", or undefined if none speaks it. */
export function pickVoice(voices: SpeechSynthesisVoice[], tag: string): SpeechSynthesisVoice | undefined {
  const wanted = tag.replace('_', '-').toLowerCase();
  const sameLanguage = voices.filter((voice) => base(voice.lang) === base(tag));
  const score = (voice: SpeechSynthesisVoice) =>
    (voice.lang.replace('_', '-').toLowerCase() === wanted ? 4 : 0) + (NATURAL.test(voice.name) ? 2 : 0) + (ROBOTIC.test(voice.name) ? -3 : 0) + (voice.localService ? 0 : 1);
  return [...sameLanguage].sort((a, b) => score(b) - score(a))[0];
}

/** Sentences, in order. Speaking them one by one gives natural pauses instead of one long breath. */
export function splitSentences(text: string): string[] {
  return text.split(/(?<=[.!?।॥])\s+/).map((part) => part.trim()).filter(Boolean); // a decimal such as 4.30 has no space after its dot, so it stays whole
}
