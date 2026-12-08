'use client';

import { Palette } from 'lucide-react';
import { PALETTES, isPaletteId } from '@/lib/palettes';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { cn } from '@/lib/utils';
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { usePalette } from './PaletteProvider';

/** Colour theme picker: each row shows four swatches of the combination next to its name. */
export function PaletteSwitcher({ className }: { className?: string }) {
  const { t } = useI18n();
  const { palette, setPalette } = usePalette();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={t('common.colorTheme')}
        className={cn('grid size-9 place-items-center rounded-full border bg-card/60 text-muted-foreground backdrop-blur transition-colors hover:text-foreground', className)}>
        <Palette className="size-4" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuRadioGroup value={palette} onValueChange={(v) => isPaletteId(v) && setPalette(v)}>
          {PALETTES.map((p) => (
            <DropdownMenuRadioItem key={p.id} value={p.id} className="justify-between gap-3">
              <span>{t(p.nameKey)}</span>
              <span className="flex shrink-0 -space-x-1" aria-hidden>
                {p.swatches.map((c) => <span key={c} className="size-4 rounded-full ring-1 ring-foreground/20" style={{ background: c }} />)}
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
