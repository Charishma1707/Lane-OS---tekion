'use client';

import { useRef } from 'react';
import { cn } from '@/lib/utils';

/** Six boxes for the emailed code. Typing advances, Backspace goes back, and pasting a full code fills every box. */
export function OtpInput({ value, onChange, disabled, error }: { value: string; onChange: (v: string) => void; disabled?: boolean; error?: boolean }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? '');
  const set = (index: number, char: string) => {
    const next = digits.slice(); next[index] = char; onChange(next.join(''));
  };
  return (
    <div className="flex justify-between gap-2" role="group" aria-label="6-digit code">
      {digits.map((digit, i) => (
        <input key={i} ref={(el) => { refs.current[i] = el; }} value={digit} disabled={disabled} inputMode="numeric" autoComplete={i === 0 ? 'one-time-code' : 'off'} maxLength={1}
          aria-label={`Digit ${i + 1}`}
          className={cn('size-12 rounded-xl border bg-card/60 text-center text-xl font-semibold outline-none transition-all focus:border-primary focus:ring-4 focus:ring-primary/15 sm:size-14', error && 'border-destructive')}
          onChange={(e) => { const c = e.target.value.replace(/\D/g, '').slice(-1); set(i, c); if (c && i < 5) refs.current[i + 1]?.focus(); }}
          onKeyDown={(e) => { if (e.key === 'Backspace' && !digits[i] && i > 0) { refs.current[i - 1]?.focus(); } }}
          onPaste={(e) => { const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6); if (pasted) { e.preventDefault(); onChange(pasted); refs.current[Math.min(pasted.length, 5)]?.focus(); } }} />
      ))}
    </div>
  );
}
