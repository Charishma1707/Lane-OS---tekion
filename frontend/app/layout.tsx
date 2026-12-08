import type { Metadata } from 'next';
import { Providers } from '@/components/providers';
import './fonts.css';
import './globals.css';
import { PALETTES, PALETTE_STORAGE_KEY } from '@/lib/palettes';

/** Runs before the page is drawn, so a saved colour theme shows from the first moment instead of flashing the default blue. */
const APPLY_PALETTE = `try{var p=localStorage.getItem(${JSON.stringify(PALETTE_STORAGE_KEY)});if(${JSON.stringify(PALETTES.map((x) => x.id).filter((id) => id !== 'default'))}.indexOf(p)>-1)document.documentElement.dataset.palette=p}catch(e){}`;

export const metadata: Metadata = {
  title: 'LaneOS | Smarter car service, start to finish',
  description: 'Book a service, describe the problem in your own language, and follow your repair live. Clear pricing, honest timings.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: APPLY_PALETTE }} /></head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
