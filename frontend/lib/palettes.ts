/**
 * Colour combinations people can pick from the menu next to the light/dark switch.
 * The colours themselves live in app/globals.css as [data-palette="id"] rules (one for light, one for dark); this list is
 * the menu: the id, the interface-text key for its name, and four swatches shown beside it.
 */
export const PALETTES = [
  { id: 'default', nameKey: 'palette.default', swatches: ['#001d39', '#0a4174', '#7bbde8', '#bdd8e9'] },
  { id: 'twilight', nameKey: 'palette.twilight', swatches: ['#0e1b48', '#c18db4', '#e2cad8', '#87a7d0'] },
  { id: 'coffee', nameKey: 'palette.coffee', swatches: ['#561c24', '#6d2932', '#c7b7a3', '#e8d8c4'] },
  { id: 'forest', nameKey: 'palette.forest', swatches: ['#0f2a1d', '#375534', '#6b9071', '#aec3b0'] },
  { id: 'sunset', nameKey: 'palette.sunset', swatches: ['#45141b', '#a42527', '#fe8492', '#5196ce'] },
  { id: 'ocean', nameKey: 'palette.ocean', swatches: ['#021024', '#052659', '#5483b3', '#c1e8ff'] },
  { id: 'peach', nameKey: 'palette.peach', swatches: ['#fea38e', '#fba2a8', '#f3b5a0', '#ffe4c9'] },
] as const;

export type PaletteId = (typeof PALETTES)[number]['id'];
export const DEFAULT_PALETTE: PaletteId = 'default';
export const PALETTE_STORAGE_KEY = 'laneos-palette';

/** True for one of the colour themes listed in PALETTES. */
export function isPaletteId(value: unknown): value is PaletteId {
  return typeof value === 'string' && PALETTES.some((p) => p.id === value);
}
