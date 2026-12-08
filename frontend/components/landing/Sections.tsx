'use client';

import { AnimatePresence, motion, useScroll, useSpring } from 'framer-motion';
import {
  BellRing, CalendarClock, ChevronDown, ClipboardCheck, Clock3, FileClock, Languages, Mail, MapPin, Package, Phone, RefreshCw,
  ScanSearch, ShieldCheck, Sparkles, Star, Timer, UserCheck, Wallet, type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { usePublicContent } from '@/hooks/usePublicContent';
import { useT } from '@/lib/i18n/I18nProvider';
import { cn } from '@/lib/utils';

const reveal = { initial: { opacity: 0, y: 56 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-80px' }, transition: { duration: 0.75, ease: [0.22, 1, 0.36, 1] as const } };
/** Cards in a row slide in from the right, one after another. */
const fromSide = { ...reveal, initial: { opacity: 0, x: 72 }, whileInView: { opacity: 1, x: 0 } };
const FEATURE_ICONS: LucideIcon[] = [ScanSearch, CalendarClock, ClipboardCheck, Languages, Clock3, FileClock, BellRing, Package, RefreshCw];
const WHY_ICONS: LucideIcon[] = [Timer, Wallet, UserCheck, ClipboardCheck, Sparkles, Languages];
/** A few related brand hues, so neighbouring cards can be told apart (colours are in globals.css). */
const TONES = ['blue', 'teal', 'indigo', 'steel'] as const;
const tone = (i: number) => `tone tone-${TONES[i % TONES.length]}`;
const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

export function SectionHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <motion.div {...reveal} className="mx-auto max-w-2xl text-center">
      <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h2>
      {subtitle && <p className="mt-3 text-muted-foreground">{subtitle}</p>}
    </motion.div>
  );
}

/** Card whose soft glow follows the cursor. */
function Spotlight({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('group relative overflow-hidden rounded-2xl border bg-card transition-transform duration-300 hover:-translate-y-1', className)}
      onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`); e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`); }}>
      <div className="spotlight pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" aria-hidden />
      <div className="relative">{children}</div>
    </div>
  );
}

export function Features() {
  const t = useT();
  return (
    <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-24 sm:px-6">
      <SectionHeading title={t('features.title')} subtitle={t('features.subtitle')} />
      <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURE_ICONS.map((Icon, i) => (
          <motion.div key={i} {...reveal} transition={{ ...reveal.transition, delay: (i % 3) * 0.08 }}>
            <Spotlight className={cn(tone(i), 'h-full border-[color:var(--tone-line)] bg-[color:var(--tone-soft)] p-6')}>
              <span className="grid size-11 place-items-center rounded-xl bg-[color:var(--tone)] text-white shadow-[0_8px_18px_-8px_var(--tone)] transition-transform duration-300 group-hover:scale-110 group-hover:rotate-3"><Icon className="size-5" aria-hidden /></span>
              <h3 className="mt-5 text-lg font-semibold">{t(`features.${i + 1}.title`)}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t(`features.${i + 1}.text`)}</p>
            </Spotlight>
          </motion.div>
        ))}
      </div>
    </section>
  );
}

export function HowItWorks() {
  const t = useT();
  const ref = useRef<HTMLOListElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 75%', 'end 60%'] });
  const fill = useSpring(scrollYProgress, { stiffness: 120, damping: 24 });
  return (
    <section id="how" className="band scroll-mt-20 border-y py-24">
      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        <SectionHeading title={t('how.title')} subtitle={t('how.subtitle')} />
        <ol ref={ref} className="relative mt-16 space-y-10 pl-14 sm:pl-20">
          <span className="absolute bottom-2 left-[1.35rem] top-2 w-px bg-border sm:left-[2.1rem]" aria-hidden />
          <motion.span style={{ scaleY: fill }} className="absolute bottom-2 left-[1.35rem] top-2 w-px origin-top bg-primary sm:left-[2.1rem]" aria-hidden />
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <motion.li key={n} {...reveal} className="relative">
              <span className={cn(tone(n - 1), 'absolute -left-14 top-0 grid size-11 place-items-center rounded-full bg-[color:var(--tone)] text-sm font-semibold text-white shadow-[0_8px_18px_-8px_var(--tone)] sm:-left-20 sm:size-[3.25rem]')}>{n}</span>
              <h3 className="text-xl font-semibold">{t(`how.${n}.title`)}</h3>
              <p className="mt-1.5 text-muted-foreground">{t(`how.${n}.text`)}</p>
            </motion.li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function ContentError({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  return <p className="text-center text-sm text-muted-foreground">{t('common.somethingWrong')} <button onClick={onRetry} className="font-medium text-primary hover:underline">{t('common.tryAgain')}</button></p>;
}

export function ServicesSection() {
  const t = useT();
  const q = usePublicContent('services');
  return (
    <section id="services" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-24 sm:px-6">
      <SectionHeading title={t('services.title')} subtitle={t('services.subtitle')} />
      <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {q.isLoading && Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-44 rounded-2xl" />)}
        {q.data?.map((s, i) => (
          <motion.div key={s.id} {...fromSide} transition={{ ...reveal.transition, delay: (i % 3) * 0.1 }}>
            <Spotlight className="flex h-full flex-col p-6">
              <span className="w-fit rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">{s.category}</span>
              <h3 className="mt-3 text-lg font-semibold">{s.name}</h3>
              <p className="mt-1.5 flex-1 text-sm leading-relaxed text-muted-foreground">{s.description}</p>
              <div className="mt-5 flex items-end justify-between border-t pt-4 text-sm">
                <span className="text-muted-foreground">{t('services.typical')}: <span className="num font-medium text-foreground">{s.durationMin >= 90 ? `${(s.durationMin / 60).toFixed(1).replace('.0', '')} ${t('services.hr')}` : `${s.durationMin} ${t('services.min')}`}</span></span>
                <span><span className="text-xs text-muted-foreground">{t('services.from')} </span><span className="num text-lg font-semibold">{rupees(s.priceFromInr)}</span></span>
              </div>
            </Spotlight>
          </motion.div>
        ))}
      </div>
      {q.isError && <ContentError onRetry={() => q.refetch()} />}
      {q.data?.length === 0 && <p className="text-center text-sm text-muted-foreground">{t('services.empty')}</p>}
    </section>
  );
}

export function WhyChooseUs() {
  const t = useT();
  return (
    <section className="band border-y py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading title={t('why.title')} subtitle={t('why.subtitle')} />
        <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {WHY_ICONS.map((Icon, i) => (
            <motion.div key={i} {...reveal} transition={{ ...reveal.transition, delay: (i % 3) * 0.08 }}>
              <Spotlight className={cn(tone(i + 3), 'h-full p-6')}>
                <span className="grid size-11 place-items-center rounded-xl bg-[color:var(--tone-soft)] text-[color:var(--tone)] ring-1 ring-[color:var(--tone-line)]"><Icon className="size-5" aria-hidden /></span>
                <h3 className="mt-4 font-semibold">{t(`why.${i + 1}.title`)}</h3>
                <p className="mt-1.5 text-sm text-muted-foreground">{t(`why.${i + 1}.text`)}</p>
              </Spotlight>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Testimonials() {
  const t = useT();
  const q = usePublicContent('testimonials');
  if (q.data?.length === 0) return null;
  return (
    <section className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
      <SectionHeading title={t('testimonials.title')} subtitle={t('testimonials.subtitle')} />
      <div className="mt-14 grid gap-4 md:grid-cols-3">
        {q.isLoading && Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-48 rounded-2xl" />)}
        {q.data?.map((x, i) => (
          <motion.figure key={x.id} {...fromSide} transition={{ ...reveal.transition, delay: i * 0.1 }} className="flex flex-col rounded-2xl border bg-card p-6">
            <div className="flex gap-0.5 text-amber" aria-label={`${x.rating} / 5`}>{Array.from({ length: x.rating }, (_, s) => <Star key={s} className="size-4 fill-current" aria-hidden />)}</div>
            <blockquote className="mt-4 flex-1 leading-relaxed">“{x.quote}”</blockquote>
            <figcaption className="mt-5 flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-full bg-primary/15 text-sm font-semibold text-primary">{x.authorName.charAt(0)}</span>
              <span className="text-sm"><span className="block font-medium">{x.authorName}</span><span className="text-muted-foreground">{x.authorRole}</span></span>
            </figcaption>
          </motion.figure>
        ))}
      </div>
    </section>
  );
}

export function Faq() {
  const t = useT();
  const q = usePublicContent('faqs');
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-4 py-24 sm:px-6">
      <SectionHeading title={t('faq.title')} subtitle={t('faq.subtitle')} />
      <div className="mt-12 divide-y rounded-2xl border bg-card">
        {q.isLoading && Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="m-4 h-6" />)}
        {q.data?.map((f) => {
          const isOpen = open === f.id;
          return (
            <div key={f.id}>
              <h3>
                <button onClick={() => setOpen(isOpen ? null : f.id)} aria-expanded={isOpen} className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left font-medium transition-colors hover:text-primary">
                  {f.question}
                  <ChevronDown className={cn('size-5 shrink-0 text-muted-foreground transition-transform duration-300', isOpen && 'rotate-180 text-primary')} aria-hidden />
                </button>
              </h3>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.28 }} className="overflow-hidden">
                    <p className="px-5 pb-5 leading-relaxed text-muted-foreground">{f.answer}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
      {q.isError && <div className="mt-4"><ContentError onRetry={() => q.refetch()} /></div>}
      {q.data?.length === 0 && <p className="mt-6 text-center text-sm text-muted-foreground">{t('faq.empty')}</p>}
    </section>
  );
}

export function About() {
  const t = useT();
  return (
    <section id="about" className="band scroll-mt-20 border-y py-24">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-2">
        <motion.div {...reveal}>
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t('about.title')}</h2>
          <p className="mt-5 leading-relaxed text-muted-foreground">{t('about.text1')}</p>
          <p className="mt-4 leading-relaxed text-muted-foreground">{t('about.text2')}</p>
        </motion.div>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
          {[Clock3, Wallet, ShieldCheck].map((Icon, i) => (
            <motion.div key={i} {...reveal} transition={{ ...reveal.transition, delay: i * 0.1 }} className={cn(tone(i + 1), 'rounded-2xl border bg-card p-5 text-center')}>
              <span className="mx-auto grid size-11 place-items-center rounded-xl bg-[color:var(--tone)] text-white"><Icon className="size-5" aria-hidden /></span><p className="mt-3 font-medium">{t(`about.value${i + 1}`)}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Contact() {
  const t = useT();
  const rows = [[Mail, t('contact.email'), 'hello@laneos.example'], [Phone, t('contact.phone'), '+91 20 0000 0000'], [Clock3, t('contact.hours'), t('contact.hoursValue')], [MapPin, t('contact.address'), 'Baner, Pune, Maharashtra']] as const;
  return (
    <section id="contact" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-24 sm:px-6">
      <SectionHeading title={t('contact.title')} subtitle={t('contact.subtitle')} />
      <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {rows.map(([Icon, label, value], i) => (
          <motion.div key={label} {...reveal} transition={{ ...reveal.transition, delay: i * 0.07 }} className={cn(tone(i + 5), 'rounded-2xl border bg-card p-5')}>
            <span className="grid size-10 place-items-center rounded-xl bg-[color:var(--tone-soft)] text-[color:var(--tone)] ring-1 ring-[color:var(--tone-line)]"><Icon className="size-5" aria-hidden /></span><p className="mt-3 text-xs uppercase tracking-wider text-muted-foreground">{label}</p><p className="mt-1 font-medium">{value}</p>
          </motion.div>
        ))}
      </div>
    </section>
  );
}

export function CallToAction() {
  const t = useT();
  return (
    <section className="px-4 pb-24 sm:px-6">
      <motion.div {...reveal} className="grain relative mx-auto max-w-5xl overflow-hidden rounded-3xl bg-gradient-to-br from-deep to-navy px-6 py-16 text-center text-white">
        <div className="absolute -right-20 -top-20 size-72 rounded-full bg-white/10 blur-3xl" aria-hidden />
        <h2 className="relative text-3xl font-semibold sm:text-4xl">{t('cta.title')}</h2>
        <p className="relative mx-auto mt-3 max-w-lg text-white/80">{t('cta.text')}</p>
        <Link href="/register" className="relative mt-8 inline-flex h-12 items-center rounded-full bg-white px-8 font-medium text-navy transition-transform hover:scale-105">{t('cta.button')}</Link>
      </motion.div>
    </section>
  );
}
