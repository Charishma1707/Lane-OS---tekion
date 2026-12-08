'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUp, ExternalLink, Mic, RotateCcw, Square, Volume2, VolumeX } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useAssistant } from '@/hooks/useAssistant';
import { reportText } from './reportText';
import { useTheme } from 'next-themes';
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { cn } from '@/lib/utils';
import { ListeningBars, Orb } from './Orb';


/** The full-screen voice assistant: orb, language chips, starter cards, conversation, and the composer. */
export function AssistantScreen({ userName }: { userName?: string }) {
  const { t: tr, lang } = useI18n();
  const { resolvedTheme } = useTheme();
  const theme = resolvedTheme === 'dark' ? 'dark' : 'light';
  const [draft, setDraft] = useState('');
  const a = useAssistant(lang);
  /** Short names for the assistant's own strings: t.hello, t.title ... come from the shared language files. */
  const t = {
    hello: tr('assistant.hello'), title: tr('assistant.title'), placeholder: tr('assistant.placeholder'), listening: tr('assistant.listening'),
    thinking: tr('assistant.thinking'), speaking: tr('assistant.speaking'), idle: tr('assistant.idle'), sources: tr('assistant.sources'),
    tryAgain: tr('assistant.tryAgain'), stop: tr('assistant.stop'), mute: tr('assistant.mute'), unmute: tr('assistant.unmute'),
    starters: [1, 2, 3, 4].map((n) => tr(`assistant.starter${n}`)),
  };
  const end = useRef<HTMLDivElement>(null);
  const started = a.messages.length > 0;

  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [a.messages.length, a.status]);

  /** Carries what the customer said into "Report a problem". */
  const reportHref = (href: string, upTo: number) => {
    if (!href.startsWith('/portal/complaint/new')) return href;
    return `${href}?text=${encodeURIComponent(reportText(a.messages, upTo, a.messages[upTo]?.reply?.intent))}`;
  };

  const submit = (text: string) => { setDraft(''); void a.send(text); };
  const statusText = a.status === 'listening' ? `${t.listening} ${a.seconds}s` : a.status === 'thinking' ? t.thinking : a.status === 'speaking' ? t.speaking : t.idle;

  return (
    <section className="assistant relative -mx-4 -my-8 flex min-h-[calc(100vh-4.5rem)] flex-col overflow-hidden px-4 py-6 sm:-mx-6 sm:px-6"
      data-theme={theme} style={{ background: 'var(--a-bg)', color: 'var(--a-text)' }} aria-label="LaneOS voice assistant">
      {/* top bar */}
      <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3">
        <LanguageSwitcher />
        <div className="flex gap-2">
          <IconButton label={a.muted ? t.unmute : t.mute} onClick={() => a.setMuted(!a.muted)}>{a.muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}</IconButton>
          <ThemeToggle />
        </div>
      </div>

      {/* orb + greeting (shrinks once the conversation starts) */}
      <motion.div layout className={cn('mx-auto flex w-full max-w-3xl flex-col items-center text-center', started ? 'pt-0' : 'pt-4')}>
        <div className={cn('transition-all duration-500', started ? '-my-14 scale-[0.45]' : '-my-6')}>
          <Orb status={a.status} level={a.level} />
        </div>
        {!started && (
          <>
            <p className="text-lg font-medium" style={{ color: 'var(--a-accent)' }}>{t.hello}{userName ? `, ${userName.split(' ')[0]}` : ''}</p>
            <h1 className="mt-1 max-w-md text-3xl font-semibold leading-tight sm:text-4xl" style={{ fontFamily: 'var(--font-body)', fontStretch: '100%' }}>{t.title}</h1>
          </>
        )}
        <p className="mt-3 text-sm" style={{ color: 'var(--a-muted)' }} role="status" aria-live="polite">{statusText}</p>
        {a.status === 'listening' && <div className="mt-2"><ListeningBars /></div>}
        {a.status === 'speaking' && <button onClick={a.stopSpeaking} className="mt-2 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs" style={{ borderColor: 'var(--a-border)', background: 'var(--a-card)' }}><Square className="size-3" />{t.stop}</button>}
      </motion.div>

      {/* starter cards */}
      {!started && (
        <div className="mx-auto mt-6 grid w-full max-w-3xl gap-3 sm:grid-cols-2">
          {t.starters.map((q, i) => (
            <motion.button key={q} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.06 }}
              onClick={() => submit(q)} whileHover={{ y: -3 }} whileTap={{ scale: 0.98 }}
              className="rounded-2xl border p-4 text-left text-sm font-medium shadow-sm backdrop-blur" style={{ background: 'var(--a-card)', borderColor: 'var(--a-border)' }}>
              {q}
            </motion.button>
          ))}
        </div>
      )}

      {/* conversation */}
      {started && (
        <div className="mx-auto mt-2 w-full max-w-3xl flex-1 space-y-3 overflow-y-auto pb-4" aria-live="polite">
          <AnimatePresence initial={false}>
            {a.messages.map((m, index) => (
              <motion.div key={m.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className={cn('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
                <div className={cn('max-w-[88%] rounded-3xl px-4 py-3 text-[15px] leading-relaxed', m.role === 'user' ? 'rounded-br-md' : 'rounded-bl-md border backdrop-blur')}
                  style={m.role === 'user' ? { background: 'var(--a-user)', color: 'var(--a-user-text)' } : { background: 'var(--a-card)', borderColor: m.error ? 'var(--destructive)' : 'var(--a-border)' }}>
                  <p lang={m.lang}>{m.text}</p>
                  {m.error && m.retry && <button onClick={m.retry} className="mt-2 inline-flex items-center gap-1 text-sm font-medium" style={{ color: 'var(--a-accent)' }}><RotateCcw className="size-3.5" />{t.tryAgain}</button>}
                  {m.reply && (
                    <div className="mt-3 space-y-2">
                      {m.reply.actions.map((act) => (
                        <Link key={act.href} href={reportHref(act.href, index)} className="mr-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium text-white" style={{ background: 'linear-gradient(135deg, var(--a-accent), var(--a-accent-2))' }}>
                          {act.label}<ExternalLink className="size-3.5" />
                        </Link>
                      ))}
                      {m.reply.citations.length > 0 && (
                        <p className="text-xs" style={{ color: 'var(--a-muted)' }}>{t.sources}: {[...new Set(m.reply.citations.map((c) => c.title))].slice(0, 3).join(' · ')}</p>
                      )}
                      {m.reply === a.messages.at(-1)?.reply && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {m.reply.suggestions.map((s) => (
                            <button key={s} onClick={() => submit(s)} className="rounded-full border px-3 py-1 text-xs font-medium transition-colors hover:border-[color:var(--a-accent)]" style={{ borderColor: 'var(--a-border)' }}>{s}</button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
          <div ref={end} />
        </div>
      )}
      {!started && <div className="flex-1" />}

      {/* composer */}
      <div className="sticky bottom-3 mx-auto mt-4 w-full max-w-3xl">
        {a.micError && <p className="mb-2 text-center text-sm text-destructive" role="alert">{a.micError}</p>}
        <form onSubmit={(e) => { e.preventDefault(); submit(draft); }}
          className="flex items-center gap-2 rounded-full border p-2 pl-5 shadow-lg backdrop-blur-xl" style={{ background: 'var(--a-card)', borderColor: 'var(--a-border)' }}>
          <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t.placeholder} aria-label={t.placeholder} maxLength={600}
            className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-[color:var(--a-muted)]" />
          {draft.trim() ? (
            <button type="submit" aria-label="Send" className="grid size-11 place-items-center rounded-full text-white" style={{ background: 'linear-gradient(135deg, var(--a-accent), var(--a-accent-2))' }}><ArrowUp className="size-5" /></button>
          ) : (
            <button type="button" onClick={a.toggleMic} disabled={!a.micSupported || a.status === 'thinking'}
              aria-label={a.status === 'listening' ? 'Stop and send' : 'Start speaking'} aria-pressed={a.status === 'listening'}
              className={cn('grid size-11 place-items-center rounded-full text-white transition-transform active:scale-95 disabled:opacity-40', a.status === 'listening' && 'animate-pulse')}
              style={{ background: a.status === 'listening' ? 'linear-gradient(135deg, #ff4d4d, #ff4d88)' : 'linear-gradient(135deg, var(--a-accent), var(--a-accent-2))' }}>
              {a.status === 'listening' ? <Square className="size-4 fill-current" /> : <Mic className="size-5" />}
            </button>
          )}
        </form>
      </div>
    </section>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-label={label} title={label} className="grid size-9 place-items-center rounded-full border backdrop-blur transition-transform active:scale-95"
      style={{ background: 'var(--a-card)', borderColor: 'var(--a-border)' }}>{children}</button>
  );
}
