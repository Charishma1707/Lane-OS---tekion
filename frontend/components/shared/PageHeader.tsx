import { LogoMark } from '@/components/layout/Logo';
import { cn } from '@/lib/utils';

interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  className?: string;
}

export function PageHeader({ title, description, actions, className }: PageHeaderProps) {
  return (
    <header className={cn('mb-6 flex flex-wrap items-end justify-between gap-3', className)}>
      <div>
        <h1 className="text-2xl font-semibold sm:text-3xl">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** The dashed lane marking. It separates lanes of content, so use it between sections, not as decoration. */
export function LaneDivider({ className }: { className?: string }) {
  return <div role="separator" className={cn('lane-line w-full opacity-70', className)} />;
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: React.ReactNode }) {
  return (
    <div className="rise relative overflow-hidden rounded-2xl border border-dashed border-input bg-card/60 px-6 py-12 text-center">
      <div className="pointer-events-none absolute inset-x-0 -top-24 mx-auto size-48 rounded-full bg-sky-brand/20 blur-3xl" aria-hidden />
      <LogoMark className="float-slow mx-auto mb-4 size-14" />
      <p className="relative font-medium">{title}</p>
      {hint && <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
