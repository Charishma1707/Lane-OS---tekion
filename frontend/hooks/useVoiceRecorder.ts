'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const MAX_SECONDS = 30; // Sarvam's REST speech-to-text accepts clips of about 30 seconds

/** Records microphone audio in the browser and returns it as a Blob ready to upload. */
export function useVoiceRecorder() {
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);

  const stop = useCallback(() => {
    clearInterval(timer.current);
    if (recorder.current?.state === 'recording') recorder.current.stop();
    setRecording(false);
  }, []);

  const start = useCallback(async () => {
    setError(null);
    setBlob(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const media = new MediaRecorder(stream);
      chunks.current = [];
      media.ondataavailable = (event) => chunks.current.push(event.data);
      media.onstop = () => {
        setBlob(new Blob(chunks.current, { type: media.mimeType || 'audio/webm' }));
        stream.getTracks().forEach((track) => track.stop());
      };
      media.start();
      recorder.current = media;
      setSeconds(0);
      setRecording(true);
      timer.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch {
      setError('Microphone access was blocked. Allow it in your browser, or upload an audio file instead.');
    }
  }, []);

  useEffect(() => { if (seconds >= MAX_SECONDS) stop(); }, [seconds, stop]);
  useEffect(() => () => clearInterval(timer.current), []);

  const reset = useCallback(() => { setBlob(null); setSeconds(0); }, []);
  return { supported: typeof navigator !== 'undefined' && !!navigator.mediaDevices, recording, seconds, blob, error, start, stop, reset, maxSeconds: MAX_SECONDS };
}
