import { Logo } from './Logo';

/** Kept for existing screens: the wordmark is now the LaneOS logo. `inverted` is for dark backgrounds. */
export function Wordmark({ className, href = '/', inverted }: { className?: string; href?: string; inverted?: boolean }) {
  return <Logo href={href} className={className} inverted={inverted} />;
}
