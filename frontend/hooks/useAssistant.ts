'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { pickVoice, splitSentences } from '@/lib/browserVoice';
import { browserTag } from '@/lib/i18n/languages';
import { assistantService, type AssistantLang, type AssistantReply, type ChatTurn } from '@/services/assistant';
import { useVoiceRecorder } from './useVoiceRecorder';

export type AssistantStatus = 'idle' | 'listening' | 'thinking' | 'speaking';
export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  lang: AssistantLang;
  reply?: AssistantReply;
  error?: boolean;
  retry?: () => void;
}

let nextId = 1;
const HISTORY_TURNS = 4; // the last two questions and answers: enough to know what "it" or "the problem" refers to

/** The chat so far as the AI service reads it: failed replies left out, assistant turns in English, each turn trimmed to 600 characters. */
export function recentTurns(messages: ChatMessage[]): ChatTurn[] {
  return messages
    .filter((m) => !m.error && m.text.trim())
    .slice(-HISTORY_TURNS)
    .map((m) => ({
      role: m.role === 'user' ? 'customer' : 'assistant',
      text: (m.role === 'assistant' ? m.reply?.answerEnglish || m.text : m.text).trim().slice(0, 600),
    }));
}

/** The subject the last answered reply carried ("The red oil can light is on"), to send back with the next message. */
export function currentTopic(messages: ChatMessage[]): string {
  return [...messages].reverse().find((m) => m.role === 'assistant' && !m.error && m.reply)?.reply?.topic ?? '';
}

/**
 * All the behaviour of the voice assistant in one place.
 * - send(text) / the mic button ask a question (typed or spoken)
 * - answers are shown AND spoken aloud (the server's voice, Sarvam or Gemini; the browser's own voice as a fallback)
 * - `level` (0 to 1) follows the voice volume so the orb can move with it
 */
export function useAssistant(choice: AssistantLang) {
  const recorder = useVoiceRecorder();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const messagesRef = useRef<ChatMessage[]>([]); // read when sending, so the callbacks need not change with every message
  messagesRef.current = messages;
  const [status, setStatus] = useState<AssistantStatus>('idle');
  const [level, setLevel] = useState(0);
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const frame = useRef<number>(0);
  const ctx = useRef<AudioContext | null>(null);
  const fakeLevel = useRef<ReturnType<typeof setInterval>>(undefined);

  useEffect(() => { mutedRef.current = muted; if (muted) stopSpeaking(); }, [muted]); // eslint-disable-line react-hooks/exhaustive-deps

  const stopSpeaking = useCallback(() => {
    audioRef.current?.pause();
    audioRef.current = null;
    if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
    cancelAnimationFrame(frame.current);
    clearInterval(fakeLevel.current);
    setLevel(0);
    setStatus((s) => (s === 'speaking' ? 'idle' : s));
  }, []);

  /** The device's own voice, used only when the server voice is unavailable. Reads one sentence at a time, with the best installed voice. */
  const speakWithBrowser = useCallback((text: string, lang: AssistantLang) => {
    if (typeof window === 'undefined' || !window.speechSynthesis) { setStatus('idle'); return; }
    const synth = window.speechSynthesis;
    const tag = browserTag(lang);
    const voice = pickVoice(synth.getVoices?.() ?? [], tag);
    const sentences = splitSentences(text);
    const done = () => { clearInterval(fakeLevel.current); setLevel(0); setStatus('idle'); };
    if (sentences.length === 0) { done(); return; }
    sentences.forEach((sentence, index) => {
      const utterance = new SpeechSynthesisUtterance(sentence);
      utterance.lang = voice?.lang ?? tag;
      if (voice) utterance.voice = voice;
      utterance.rate = 0.95;
      if (index === 0) utterance.onstart = () => { setStatus('speaking'); fakeLevel.current = setInterval(() => setLevel(0.25 + Math.random() * 0.5), 110); };
      utterance.onend = index === sentences.length - 1 ? done : null;
      utterance.onerror = done;
      synth.speak(utterance);
    });
  }, []);

  /** Play server audio and feed its loudness to `level` through a Web Audio analyser. */
  const speak = useCallback(async (text: string, lang: AssistantLang) => {
    if (mutedRef.current || !text) { setStatus('idle'); return; }
    try {
      const spoken = await assistantService.speak(text, lang);
      const audio = new Audio(`data:${spoken.mimeType};base64,${spoken.audioBase64}`);
      audioRef.current = audio;
      try {
        ctx.current ??= new AudioContext();
        const analyser = ctx.current.createAnalyser();
        analyser.fftSize = 256;
        ctx.current.createMediaElementSource(audio).connect(analyser);
        analyser.connect(ctx.current.destination);
        const samples = new Uint8Array(analyser.fftSize);
        const tick = () => {
          analyser.getByteTimeDomainData(samples);
          let sum = 0;
          for (const v of samples) sum += ((v - 128) / 128) ** 2;
          setLevel(Math.min(1, Math.sqrt(sum / samples.length) * 3));
          frame.current = requestAnimationFrame(tick);
        };
        tick();
      } catch { /* no analyser: the orb just pulses at a fixed size */ }
      audio.onended = () => { cancelAnimationFrame(frame.current); setLevel(0); setStatus('idle'); };
      setStatus('speaking');
      await audio.play();
    } catch {
      speakWithBrowser(text, lang); // server voice unavailable (no key, offline): use the device voice
    }
  }, [speakWithBrowser]);

  const finish = useCallback((reply: AssistantReply, transcript?: string, userLang?: AssistantLang) => {
    if (transcript) setMessages((m) => [...m, { id: nextId++, role: 'user', text: transcript, lang: userLang ?? reply.language }]);
    setMessages((m) => [...m, { id: nextId++, role: 'assistant', text: reply.answer, lang: reply.language, reply }]);
    void speak(reply.answer, reply.language);
  }, [speak]);

  const fail = useCallback((error: unknown, retry: () => void) => {
    const text = error instanceof ApiError ? error.message : 'Something went wrong. Please try again.';
    setMessages((m) => [...m, { id: nextId++, role: 'assistant', text, lang: 'en', error: true, retry }]);
    setStatus('idle');
  }, []);

  const send = useCallback(async (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    stopSpeaking();
    const lang: AssistantLang = choice;
    const history = recentTurns(messagesRef.current);
    const topic = currentTopic(messagesRef.current);
    setMessages((m) => [...m, { id: nextId++, role: 'user', text: clean, lang }]);
    setStatus('thinking');
    try {
      finish(await assistantService.ask(clean, lang, history, topic));
    } catch (error) {
      fail(error, () => void send(clean));
    }
  }, [choice, stopSpeaking, finish, fail]);

  const sendVoice = useCallback(async (audio: Blob) => {
    stopSpeaking();
    setStatus('thinking');
    try {
      const reply = await assistantService.askByVoice(audio, choice, recentTurns(messagesRef.current), currentTopic(messagesRef.current));
      finish(reply, reply.transcript, choice);
    } catch (error) {
      fail(error, () => void sendVoice(audio));
    }
  }, [choice, stopSpeaking, finish, fail]);

  // When the recorder stops it hands over the audio: send it.
  useEffect(() => {
    if (recorder.blob) { void sendVoice(recorder.blob); recorder.reset(); }
  }, [recorder.blob]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (recorder.recording) setStatus('listening'); }, [recorder.recording]);
  useEffect(() => () => { stopSpeaking(); ctx.current?.close().catch(() => undefined); }, [stopSpeaking]);

  const toggleMic = useCallback(() => {
    if (recorder.recording) { recorder.stop(); return; }
    stopSpeaking();
    void recorder.start();
  }, [recorder, stopSpeaking]);

  return {
    messages, status, level, muted, setMuted, send, toggleMic, stopSpeaking,
    micSupported: recorder.supported, micError: recorder.error, seconds: recorder.seconds, maxSeconds: recorder.maxSeconds,
  };
}
