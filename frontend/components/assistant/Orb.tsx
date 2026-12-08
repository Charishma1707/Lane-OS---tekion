'use client';

import { motion } from 'framer-motion';
import type { AssistantStatus } from '@/hooks/useAssistant';
import { cn } from '@/lib/utils';

/**
 * The glowing orb. It is purely visual and has three jobs:
 *  - idle: breathes slowly
 *  - listening: rings spread outwards
 *  - thinking: the colours spin faster
 *  - speaking: the whole orb swells and shrinks with the voice volume (`level`, 0 to 1)
 */
export function Orb({ status, level, size = 220 }: { status: AssistantStatus; level: number; size?: number }) {
  const swell = status === 'speaking' ? 1 + level * 0.28 : status === 'listening' ? 1.06 : 1;
  return (
    <div className="relative grid place-items-center" style={{ width: size * 1.7, height: size * 1.7 }} aria-hidden>
      {status === 'listening' && [0, 0.7, 1.4].map((delay) => (
        <span key={delay} className="orb-ring absolute rounded-full border border-[color:var(--a-accent)]" style={{ width: size, height: size, animationDelay: `${delay}s` }} />
      ))}
      <motion.div
        className="relative"
        style={{ width: size, height: size }}
        animate={{ scale: swell }}
        transition={status === 'speaking' ? { duration: 0.08 } : { type: 'spring', stiffness: 120, damping: 14 }}
      >
        {/* soft glow behind */}
        <div className="absolute inset-[-18%] rounded-full opacity-60 blur-3xl" style={{ background: 'radial-gradient(circle, var(--a-accent), transparent 65%)' }} />
        {/* spinning colour field, clipped to a circle */}
        <div className="absolute inset-0 overflow-hidden rounded-full shadow-[0_20px_60px_-15px_var(--a-accent)]">
          <div className={cn('absolute inset-[-30%]', status === 'thinking' ? 'orb-spin-fast' : 'orb-spin')}
            style={{ background: 'conic-gradient(from 0deg, var(--a-accent), #4cc9ff, var(--a-accent-2), #ffd36b, var(--a-accent))', filter: 'blur(22px)' }} />
          <div className="orb-spin-rev absolute inset-[10%] rounded-full opacity-80"
            style={{ background: 'radial-gradient(circle at 30% 30%, rgba(255,255,255,0.95), rgba(255,255,255,0) 55%)', filter: 'blur(6px)' }} />
        </div>
        {/* glass highlight */}
        <div className="absolute inset-0 rounded-full" style={{ boxShadow: 'inset 0 0 40px rgba(255,255,255,0.45), inset 0 -20px 50px rgba(0,0,0,0.12)' }} />
      </motion.div>
    </div>
  );
}

/** The little bars that dance while the microphone is open. */
export function ListeningBars() {
  return (
    <div className="flex h-8 items-center gap-1" aria-hidden>
      {Array.from({ length: 24 }, (_, i) => (
        <span key={i} className="voice-bar w-1 rounded-full bg-[color:var(--a-accent)]"
          style={{ height: '100%', animationDelay: `${(i % 8) * 0.11}s`, animationDuration: `${0.7 + (i % 5) * 0.12}s` }} />
      ))}
    </div>
  );
}
