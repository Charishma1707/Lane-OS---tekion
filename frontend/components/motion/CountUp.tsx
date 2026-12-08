'use client';

import { useEffect, useState } from 'react';
import { prefersStill } from './prefersStill';

/** The same text with every number in it scaled by `progress` (0 to 1); symbols and words stay as they are. */
export function countedText(value: string, progress: number): string {
  if (progress >= 1) return value;
  return value.replace(/\d[\d,]*/g, (digits) => {
    const now = Math.round(Number(digits.replaceAll(',', '')) * progress);
    return digits.includes(',') ? now.toLocaleString('en-IN') : String(now);
  });
}

/** A figure that counts up when it first appears. Where the browser cannot animate, it is simply shown. */
export function CountUp({ value, durationMs = 900 }: { value: string | number; durationMs?: number }) {
  const text = String(value);
  const [progress, setProgress] = useState(1);
  useEffect(() => {
    if (!window.matchMedia || prefersStill()) return;
    let frame = 0;
    let start = 0;
    const tick = (time: number) => {
      start ||= time;
      const t = Math.min(1, (time - start) / durationMs);
      setProgress(1 - (1 - t) ** 3);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    setProgress(0);
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); setProgress(1); };
  }, [durationMs]);
  return <>{countedText(text, progress)}</>;
}
