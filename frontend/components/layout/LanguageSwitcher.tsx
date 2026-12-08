'use client';

import { Check, Globe } from 'lucide-react';
import { LANGUAGES } from '@/lib/i18n/languages';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { cn } from '@/lib/utils';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

/** Language picker. Shows every language in its own script so people can always find theirs. */
export function LanguageSwitcher({ className, compact = false }: { className?: string; compact?: boolean }) {
  const { lang, setLang, t } = useI18n();
  const current = LANGUAGES.find((l) => l.code === lang)!;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={t('common.language')}
        className={cn('inline-flex h-9 items-center gap-1.5 rounded-full border bg-card/60 px-3 text-sm text-muted-foreground backdrop-blur transition-colors hover:text-foreground', className)}>
        <Globe className="size-4" aria-hidden />{!compact && <span>{current.native}</span>}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 w-48 overflow-y-auto">
        {LANGUAGES.map((l) => (
          <DropdownMenuItem key={l.code} onSelect={() => setLang(l.code)} className="justify-between">
            <span><span lang={l.code}>{l.native}</span> <span className="text-xs text-muted-foreground">{l.name !== l.native ? l.name : ''}</span></span>
            {l.code === lang && <Check className="size-4 text-primary" aria-hidden />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
