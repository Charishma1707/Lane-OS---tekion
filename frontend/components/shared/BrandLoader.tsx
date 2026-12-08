import { LogoMark } from '@/components/layout/Logo';

/** Shown while the app checks who is signed in: the mark and the outline of the page, never a blank screen. */
export function BrandLoader() {
  return (
    <div role="status" className="min-h-screen">
      <div className="flex items-center gap-3 border-b px-6 py-3"><LogoMark className="animate-pulse" /><div className="shimmer h-4 w-40 rounded-full" /></div>
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-8 sm:px-6">
        <div className="shimmer h-9 w-56 rounded-xl" />
        <div className="shimmer h-56 rounded-2xl" />
        <div className="grid gap-5 sm:grid-cols-2"><div className="shimmer h-32 rounded-2xl" /><div className="shimmer h-32 rounded-2xl" /></div>
      </div>
      <span className="sr-only">Loading…</span>
    </div>
  );
}
