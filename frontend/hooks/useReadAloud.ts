'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { pickVoice, splitSentences } from '@/lib/browserVoice';
import { browserTag } from '@/lib/i18n/languages';
import { assistantService, type AssistantLang } from '@/services/assistant';

/**
 * Reads one message aloud at a time, on request. Uses the server voice, and the device's own voice when that is
 * unavailable. `playing` is the id of the message being read, or null.
 */
export function useReadAloud() {
  const [playing, setPlaying] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const turn = useRef(0);

  const stop = useCallback(() => {
    turn.current += 1;
    audioRef.current?.pause();
    audioRef.current = null;
    if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
    setPlaying(null);
    setLoading(null);
  }, []);

  useEffect(() => stop, [stop]);

  const withBrowser = useCallback((id: string, text: string, lang: AssistantLang, mine: number) => {
    if (typeof window === 'undefined' || !window.speechSynthesis) { setPlaying(null); return; }
    const synth = window.speechSynthesis;
    const tag = browserTag(lang);
    const voice = pickVoice(synth.getVoices?.() ?? [], tag);
    const sentences = splitSentences(text);
    const done = () => { if (turn.current === mine) setPlaying(null); };
    if (sentences.length === 0) { done(); return; }
    setPlaying(id);
    sentences.forEach((sentence, index) => {
      const utterance = new SpeechSynthesisUtterance(sentence);
      utterance.lang = voice?.lang ?? tag;
      if (voice) utterance.voice = voice;
      utterance.rate = 0.95;
      utterance.onend = index === sentences.length - 1 ? done : null;
      utterance.onerror = done;
      synth.speak(utterance);
    });
  }, []);

  const play = useCallback(async (id: string, text: string, lang: AssistantLang) => {
    stop();
    const mine = turn.current;
    if (!text.trim()) return;
    setLoading(id);
    try {
      const spoken = await assistantService.speak(text, lang);
      if (turn.current !== mine) return;
      const audio = new Audio(`data:${spoken.mimeType};base64,${spoken.audioBase64}`);
      audioRef.current = audio;
      audio.onended = () => { if (turn.current === mine) setPlaying(null); };
      setLoading(null);
      setPlaying(id);
      await audio.play();
    } catch {
      if (turn.current !== mine) return;
      setLoading(null);
      withBrowser(id, text, lang, mine);
    }
  }, [stop, withBrowser]);

  return { play, stop, playing, loading };
}
