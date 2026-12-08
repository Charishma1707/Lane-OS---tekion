'use client';

import { Eye, EyeOff } from 'lucide-react';
import { forwardRef, useId, useState } from 'react';
import { cn } from '@/lib/utils';

interface AuthFieldProps extends React.InputHTMLAttributes<HTMLInputElement> { label: string; error?: string; hint?: string }

/** A labelled input with an animated underline, an inline error and (for passwords) a show/hide button. */
export const AuthField = forwardRef<HTMLInputElement, AuthFieldProps>(function AuthField({ label, error, hint, type = 'text', className, ...props }, ref) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const isPassword = type === 'password';
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={id} className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</label>
      <div className="group relative">
        <input id={id} ref={ref} type={isPassword && shown ? 'text' : type} aria-invalid={!!error} aria-describedby={error ? `${id}-e` : hint ? `${id}-h` : undefined}
          className={cn('h-11 w-full rounded-lg border bg-card/60 px-3.5 text-[15px] outline-none backdrop-blur transition-all placeholder:text-muted-foreground/60',
            'focus:border-primary focus:ring-4 focus:ring-primary/15', error && 'border-destructive focus:border-destructive focus:ring-destructive/15', isPassword && 'pr-11')}
          {...props} />
        {isPassword && (
          <button type="button" onClick={() => setShown((v) => !v)} aria-label={shown ? 'Hide password' : 'Show password'}
            className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:text-foreground">
            {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        )}
      </div>
      {error ? <p id={`${id}-e`} role="alert" className="text-xs text-destructive">{error}</p> : hint ? <p id={`${id}-h`} className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
});
