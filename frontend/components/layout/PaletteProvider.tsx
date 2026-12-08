'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { DEFAULT_PALETTE, PALETTE_STORAGE_KEY, isPaletteId, type PaletteId } from '@/lib/palettes';

interface PaletteValue { palette: PaletteId; setPalette: (id: PaletteId) => void }
const PaletteContext = createContext<PaletteValue>({ palette: DEFAULT_PALETTE, setPalette: () => undefined });

/** Puts the chosen colour combination on <html data-palette="...">, where the rules in globals.css pick it up. */
function apply(id: PaletteId) {
  const root = document.documentElement;
  if (id === DEFAULT_PALETTE) root.removeAttribute('data-palette'); else root.dataset.palette = id;
}

/** Holds the colour combination for the whole app and remembers it on this device. */
export function PaletteProvider({ children }: { children: React.ReactNode }) {
  const [palette, setPaletteState] = useState<PaletteId>(DEFAULT_PALETTE);

  // The page already shows the saved colours (a small script in layout.tsx sets them before first paint); this just syncs state.
  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(PALETTE_STORAGE_KEY); } catch { /* private mode: no saving, still works */ }
    const id = isPaletteId(saved) ? saved : DEFAULT_PALETTE;
    apply(id);
    setPaletteState(id);
  }, []);

  const setPalette = useCallback((id: PaletteId) => {
    apply(id);
    setPaletteState(id);
    try { if (id === DEFAULT_PALETTE) localStorage.removeItem(PALETTE_STORAGE_KEY); else localStorage.setItem(PALETTE_STORAGE_KEY, id); } catch { /* ignore */ }
  }, []);

  const value = useMemo(() => ({ palette, setPalette }), [palette, setPalette]);
  return <PaletteContext.Provider value={value}>{children}</PaletteContext.Provider>;
}

export const usePalette = () => useContext(PaletteContext);
