import Link from 'next/link';
import { cn } from '@/lib/utils';

const TILE = 'var(--deep)'; // follows the chosen colour theme

/**
 * The LaneOS mark: a crossed wrench and screwdriver, white on a blue tile so it reads on light and dark screens and as a
 * favicon. Each tool is drawn lying flat and then turned 45 degrees; the screwdriver has a blue outline so a gap shows
 * where it crosses the wrench. Keep app/icon.svg in step with this drawing.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={cn('size-10', className)} aria-hidden>
      <rect width="48" height="48" rx="16" style={{ fill: TILE }} />
      <rect x="0.5" y="0.5" width="47" height="47" rx="15.5" fill="none" stroke="#bdd8e9" strokeOpacity="0.3" />
      <g className="logo-wrench">
        <g transform="rotate(-45 24 24)">
          <rect x="11" y="22.2" width="26" height="3.6" rx="1.4" fill="#fff" />
          <circle cx="10.6" cy="24" r="5.4" fill="#fff" /><circle cx="37.4" cy="24" r="5.4" fill="#fff" />
          <rect x="4" y="22.1" width="6.8" height="3.8" rx="0.8" style={{ fill: TILE }} /><rect x="37.2" y="22.1" width="6.8" height="3.8" rx="0.8" style={{ fill: TILE }} />
        </g>
      </g>
      <g className="logo-driver">
        <g transform="rotate(45 24 24)" style={{ stroke: TILE }} strokeWidth="1.6" paintOrder="stroke" strokeLinejoin="round">
          <path d="M6.5 24 8.6 22.5H24.5V25.5H8.6Z" fill="#fff" />
          <rect x="23" y="21.3" width="3.4" height="5.4" rx="1" fill="#fff" />
          <rect x="26" y="19.3" width="16" height="9.4" rx="4.2" fill="#fff" />
          <rect x="29.5" y="21.9" width="9.5" height="1.3" rx="0.65" style={{ fill: TILE }} stroke="none" />
          <rect x="29.5" y="24.8" width="9.5" height="1.3" rx="0.65" style={{ fill: TILE }} stroke="none" />
        </g>
      </g>
    </svg>
  );
}

/** LaneOS logo: the mark plus the wordmark. */
export function Logo({ href = '/', className, showText = true, inverted = false }: { href?: string; className?: string; showText?: boolean; inverted?: boolean }) {
  return (
    <Link href={href} aria-label="LaneOS home" className={cn('logo inline-flex items-center gap-2.5', className)}>
      <LogoMark className="drop-shadow-[0_8px_14px_rgba(10,65,116,0.35)]" />
      {showText && <span className={cn('text-lg font-semibold tracking-tight', inverted ? 'text-white' : 'text-foreground')} style={{ fontFamily: 'var(--font-display)' }}>Lane<span className={inverted ? 'text-sky-brand' : 'text-teal-brand'}>OS</span></span>}
    </Link>
  );
}
