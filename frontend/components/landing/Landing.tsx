'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { BadgeCheck, CheckCircle2, Clock3, Menu, Mic, PackageCheck, ScanSearch, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher';
import { Logo } from '@/components/layout/Logo';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { usePublicContent } from '@/hooks/usePublicContent';
import { demoLoginEnabled } from '@/lib/demo';
import { useT } from '@/lib/i18n/I18nProvider';
import { cn } from '@/lib/utils';
import { About, CallToAction, Contact, Faq, Features, HowItWorks, ServicesSection, Testimonials, WhyChooseUs } from './Sections';

const NAV = [['home', '#home'], ['features', '#features'], ['how', '#how'], ['about', '#about'], ['contact', '#contact']] as const;

function Nav() {
  const t = useT();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return (
    <header className={cn('fixed inset-x-0 top-0 z-50 transition-all duration-300', scrolled ? 'border-b bg-background/80 backdrop-blur-xl' : 'bg-transparent')}>
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Logo href="#home" />
        <nav aria-label="Sections" className="ml-6 hidden gap-1 md:flex">
          {NAV.map(([key, href]) => <a key={key} href={href} className="rounded-full px-3.5 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">{t(`nav.${key}`)}</a>)}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <LanguageSwitcher compact className="hidden sm:inline-flex" /><ThemeToggle className="hidden sm:inline-flex" />
          <Link href="/login" className="hidden rounded-full px-4 py-2 text-sm font-medium hover:bg-muted sm:block">{t('nav.login')}</Link>
          <Link href="/register" className="hidden h-10 items-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground shadow-[0_8px_24px_-8px_var(--glow)] transition-transform hover:scale-[1.03] sm:inline-flex">{t('nav.getStarted')}</Link>
          <button className="grid size-10 place-items-center rounded-full border md:hidden" onClick={() => setOpen((v) => !v)} aria-label={t('nav.menu')} aria-expanded={open}>{open ? <X className="size-5" /> : <Menu className="size-5" />}</button>
        </div>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden border-b bg-background/95 backdrop-blur-xl md:hidden">
            <div className="space-y-1 px-4 py-4">
              {NAV.map(([key, href]) => <a key={key} href={href} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2.5 hover:bg-muted">{t(`nav.${key}`)}</a>)}
              <div className="flex items-center gap-2 pt-3"><LanguageSwitcher /><ThemeToggle /><Link href="/login" className="ml-auto rounded-full border px-4 py-2 text-sm">{t('nav.login')}</Link><Link href="/register" className="rounded-full bg-primary px-4 py-2 text-sm text-primary-foreground">{t('nav.getStarted')}</Link></div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}

const STEP_KEYS = ['step1', 'step2', 'step3', 'step4', 'step5', 'step6'] as const;

/** Animated "repair in progress" card: the product in one picture. */
function TrackerCard() {
  const t = useT();
  const [active, setActive] = useState(3);
  useEffect(() => { const id = setInterval(() => setActive((a) => (a >= 5 ? 1 : a + 1)), 2400); return () => clearInterval(id); }, []);
  return (
    <div className="relative mx-auto w-full max-w-sm">
      <div className="absolute -inset-6 rounded-[2.5rem] bg-primary/20 blur-3xl" aria-hidden />
      <div className="glass relative rounded-[28px] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">{t('hero.card.vehicle')}</p>
            <p className="mt-0.5 truncate font-semibold">{t('hero.card.car')}</p>
            <span className="num mt-2 inline-flex whitespace-nowrap rounded-md border border-foreground/15 bg-background/40 px-2 py-0.5 text-xs font-semibold tracking-[0.08em]">MH 12 AB 4821</span>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-primary/15 px-3 py-1 text-xs font-medium text-primary">
            <span className="size-1.5 animate-pulse rounded-full bg-primary" aria-hidden />{t('hero.card.status')}
          </span>
        </div>
        <div className="mt-6 h-1.5 overflow-hidden rounded-full bg-muted"><motion.div className="h-full rounded-full bg-gradient-to-r from-teal-brand to-sky-brand" animate={{ width: `${((active + 1) / 6) * 100}%` }} transition={{ duration: 0.8 }} /></div>
        <ul className="mt-6 space-y-3.5">
          {STEP_KEYS.map((k, i) => (
            <li key={k} className={cn('flex items-center gap-3 text-sm transition-opacity', i > active && 'opacity-40')}>
              {i < active ? <CheckCircle2 className="size-5 text-primary" aria-hidden /> : <span className={cn('grid size-5 place-items-center rounded-full border-2', i === active ? 'border-primary' : 'border-muted-foreground/40')}>{i === active && <span className="size-2 animate-pulse rounded-full bg-primary" />}</span>}
              <span className={cn(i === active && 'font-medium')}>{t(`hero.card.${k}`)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-6 flex items-center justify-center gap-2 rounded-2xl bg-muted/60 px-3 py-2.5 text-sm font-medium"><Clock3 className="size-4 text-primary" aria-hidden />{t('hero.card.eta')}</p>
      </div>
      {/* The chips sit on the card's edges and padding, never over its text. */}
      {[['hero.chip.diagnosis', ScanSearch, '-left-6 -top-5 float-slow'], ['hero.chip.parts', PackageCheck, '-right-7 top-[46%] float-slower'], ['hero.chip.voice', Mic, '-bottom-5 right-8 float-slow']].map(([key, Icon, pos]) => {
        const I = Icon as typeof Mic;
        return <div key={key as string} className={cn('glass absolute hidden items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-2 text-xs font-medium shadow-lg sm:flex', pos as string)}><I className="size-4 text-primary" aria-hidden />{t(key as string)}</div>;
      })}
    </div>
  );
}

/** The headline arrives word by word, each sliding in from the side. */
function SlidingTitle({ text }: { text: string }) {
  return (
    <h1 className="mt-6 text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl" style={{ fontStretch: '112%' }} aria-label={text}>
      {text.split(' ').map((word, i) => (
        <motion.span key={`${word}-${i}`} aria-hidden className="mr-[0.25em] inline-block" initial={{ opacity: 0, x: -36, filter: 'blur(8px)' }} animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
          transition={{ duration: 0.7, delay: 0.15 + i * 0.07, ease: [0.22, 1, 0.36, 1] }}>{word}</motion.span>
      ))}
    </h1>
  );
}

function Hero() {
  const t = useT();
  const services = usePublicContent('services');
  const ticker = services.data?.map((s) => s.name) ?? [];
  return (
    <section id="home" className="grain relative overflow-hidden pt-28">
      <div className="hero-wash absolute inset-0 -z-10" />
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 pb-20 sm:px-6 lg:grid-cols-[1.1fr_1fr]">
        <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7 }}>
          <span className="inline-flex items-center gap-2 rounded-full border bg-card/60 px-3.5 py-1.5 text-xs font-medium backdrop-blur"><span className="size-1.5 animate-pulse rounded-full bg-primary" />{t('hero.eyebrow')}</span>
          <SlidingTitle text={t('hero.title')} />
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground">{t('hero.subtitle')}</p>
          <motion.div className="mt-9 flex flex-wrap gap-3" initial={{ clipPath: 'inset(0 92% 0 0 round 999px)', opacity: 0 }} animate={{ clipPath: 'inset(-40% -10% -40% -10% round 0px)', opacity: 1 }} transition={{ duration: 0.9, delay: 0.6, ease: [0.22, 1, 0.36, 1] }}>
            <Link href="/register" className="inline-flex h-12 items-center rounded-full bg-primary px-8 font-medium text-primary-foreground shadow-[0_12px_32px_-10px_var(--glow)] transition-transform hover:scale-[1.04]">{t('hero.book')}</Link>
            <Link href="/login" className="inline-flex h-12 items-center rounded-full border bg-card/60 px-8 font-medium backdrop-blur transition-colors hover:bg-card">{demoLoginEnabled() ? t('hero.demo') : t('nav.login')}</Link>
          </motion.div>
          <ul className="mt-9 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
            {[['trust1', 'tone-teal'], ['trust2', 'tone-blue'], ['trust3', 'tone-indigo']].map(([k, hue]) => <li key={k} className={cn('tone flex items-center gap-1.5 font-medium text-foreground/80', hue)}><BadgeCheck className="size-4 text-[color:var(--tone)]" aria-hidden />{t(`hero.${k}`)}</li>)}
          </ul>
        </motion.div>
        <motion.div initial={{ opacity: 0, y: 90 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 70, damping: 16, delay: 0.25 }}><TrackerCard /></motion.div>
      </div>
      {ticker.length > 0 && (
        <div className="overflow-hidden border-y bg-card/40 py-4 backdrop-blur" aria-hidden>
          <div className="marquee gap-10">
            {[...ticker, ...ticker].map((name, i) => <span key={i} className="mr-10 flex items-center gap-10 whitespace-nowrap text-sm font-medium text-muted-foreground">{name}<span className="size-1.5 rounded-full bg-primary/60" /></span>)}
          </div>
        </div>
      )}
    </section>
  );
}

function Footer() {
  const t = useT();
  return (
    <footer className="border-t bg-card/40">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div><Logo href="#home" /><p className="mt-4 max-w-xs text-sm text-muted-foreground">{t('footer.tagline')}</p></div>
        {[['footer.product', [['nav.features', '#features'], ['how', '#how'], ['services.title', '#services'], ['faq.title', '#faq']]], ['footer.company', [['nav.about', '#about'], ['nav.contact', '#contact']]], ['footer.account', [['nav.login', '/login'], ['nav.getStarted', '/register']]]].map(([head, links]) => (
          <div key={head as string}>
            <p className="text-sm font-semibold">{t(head as string)}</p>
            <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
              {(links as string[][]).map(([key, href]) => <li key={href}><a href={href} className="transition-colors hover:text-foreground">{key === 'how' ? t('nav.how') : t(key)}</a></li>)}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t py-5 text-center text-xs text-muted-foreground">© {new Date().getFullYear()} LaneOS. {t('footer.rights')}</div>
    </footer>
  );
}

/** The public website: the first thing visitors see. Everything on it comes from language files or the database. */
export function Landing() {
  return (
    <div className="overflow-x-clip bg-background text-foreground">
      <Nav />
      <main>
        <Hero /><Features /><HowItWorks /><ServicesSection /><WhyChooseUs /><Testimonials /><Faq /><About /><Contact /><CallToAction />
      </main>
      <Footer />
    </div>
  );
}
