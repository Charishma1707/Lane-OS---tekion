import { fileUrl } from '@/lib/api';
import { cn } from '@/lib/utils';

const TITLES = new Set(['mr', 'mrs', 'ms', 'miss', 'dr']);

export const initialsOf = (name: string) =>
  name.split(/\s+/).filter((word) => word && !TITLES.has(word.replace('.', '').toLowerCase())).slice(0, 2).map((word) => word[0].toUpperCase()).join('');

/** The technician's photo, or their initials until they add one. */
export function TechnicianPhoto({ name, url, className }: { name: string; url: string | null; className?: string }) {
  const box = cn('size-16 shrink-0 rounded-full border', className);
  // eslint-disable-next-line @next/next/no-img-element
  if (url) return <img src={fileUrl(url)} alt={name} className={cn(box, 'object-cover')} />;
  return <span aria-hidden className={cn(box, 'grid place-items-center bg-muted text-lg font-semibold text-muted-foreground')}>{initialsOf(name)}</span>;
}
