'use client';

import { useEffect, useState } from 'react';
import { prefersStill } from './prefersStill';

/** A new reply written out as if it were being typed. Screen readers get the whole sentence at once. */
export function StreamedText({ text, onGrow }: { text: string; onGrow?: () => void }) {
  const letters = Array.from(text); // by character, so Indian scripts and emoji are not cut in half
  const [shown, setShown] = useState(() => (prefersStill() ? letters.length : 0));
  const done = shown >= letters.length;
  useEffect(() => {
    if (done) return;
    const id = setTimeout(() => { setShown((n) => n + 2); onGrow?.(); }, 18);
    return () => clearTimeout(id);
  }, [shown, done, onGrow]);

  if (done) return <>{text}</>;
  return <><span aria-hidden>{letters.slice(0, shown).join('')}</span><span className="sr-only">{text}</span></>;
}
