'use client';

import { MotionConfig } from 'framer-motion';
import { ThemeProvider } from 'next-themes';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { I18nProvider } from '@/lib/i18n/I18nProvider';
import { Toaster } from '@/components/ui/sonner';
import { PaletteProvider } from '@/components/layout/PaletteProvider';

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 2_000, retry: 1, refetchOnWindowFocus: true } } }),
  );
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <QueryClientProvider client={client}>
        <MotionConfig reducedMotion="user">
          <PaletteProvider><I18nProvider>{children}</I18nProvider></PaletteProvider>
          <Toaster position="top-right" />
        </MotionConfig>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
