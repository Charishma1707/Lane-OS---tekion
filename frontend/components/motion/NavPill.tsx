'use client';

import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';

/** The highlight behind the current page's link. It slides from the old link to the new one. */
export function NavPill({ id, className }: { id: string; className?: string }) {
  return <motion.span layoutId={id} className={cn('absolute inset-0 -z-10 rounded-full bg-accent', className)} transition={{ type: 'spring', stiffness: 420, damping: 36 }} aria-hidden />;
}
