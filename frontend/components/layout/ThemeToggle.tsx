'use client';

import { Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { PaletteSwitcher } from './PaletteSwitcher';

/** Light / dark switch, with the colour theme menu beside it. Renders an empty button until mounted so the server and browser markup match. */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const dark = mounted && resolvedTheme === 'dark';
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <PaletteSwitcher />
      <button type="button" onClick={() => setTheme(dark ? 'light' : 'dark')} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
        className="grid size-9 place-items-center rounded-full border bg-card/60 text-muted-foreground backdrop-blur transition-colors hover:text-foreground">
        {mounted ? (dark ? <Sun className="size-4" /> : <Moon className="size-4" />) : <span className="size-4" />}
      </button>
    </span>
  );
}
