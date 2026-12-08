'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import en from './messages/en.json';
import { DEFAULT_LANG, detectLanguage, isLangCode, type LangCode } from './languages';

type Messages = Record<string, string>;
type Vars = Record<string, string | number>;

/** Each language file is only downloaded when someone picks that language. */
const LOADERS: Record<LangCode, () => Promise<{ default: Messages }>> = {
  en: () => Promise.resolve({ default: en as Messages }),
  hi: () => import('./messages/hi.json'), mr: () => import('./messages/mr.json'), bn: () => import('./messages/bn.json'),
  gu: () => import('./messages/gu.json'), kn: () => import('./messages/kn.json'), ml: () => import('./messages/ml.json'),
  or: () => import('./messages/or.json'), pa: () => import('./messages/pa.json'), ta: () => import('./messages/ta.json'),
  te: () => import('./messages/te.json'),
};
const STORAGE_KEY = 'laneos-lang';

interface I18nValue {
  lang: LangCode;
  /** Look up a string by key. Missing translations fall back to English, then to the key itself. */
  t: (key: string, vars?: Vars) => string;
  /** Change the language everywhere. If someone is signed in, it is saved to their profile too. */
  setLang: (code: LangCode) => void;
}

const fill = (text: string, vars?: Vars) => (vars ? text.replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? `{${name}}`)) : text);

const I18nContext = createContext<I18nValue>({ lang: DEFAULT_LANG, t: (k, vars) => fill((en as Messages)[k] ?? k, vars), setLang: () => undefined });

/** Holds the chosen language, loads its message file and supplies `t()` to the whole app. */
export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<LangCode>(DEFAULT_LANG);
  const [messages, setMessages] = useState<Messages>(en as Messages);
  const user = useAuthStore((s) => s.user);
  const hydrated = useAuthStore((s) => s.hydrated);
  const applied = useRef<string | null>(null);

  const load = useCallback(async (code: LangCode) => {
    const loaded = await LOADERS[code]();
    setMessages({ ...(en as Messages), ...loaded.default });
    setLangState(code);
    if (typeof document !== 'undefined') document.documentElement.lang = code;
  }, []);

  // First visit: remembered choice, else the browser's language.
  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(STORAGE_KEY); } catch { /* storage blocked */ }
    void load(isLangCode(saved) ? saved : detectLanguage(navigator.language));
  }, [load]);

  // Signing in applies the language stored on the account (chosen at signup or in Settings).
  useEffect(() => {
    if (!hydrated || !user?.id || applied.current === user.id) return;
    applied.current = user.id;
    if (isLangCode(user.language)) {
      void load(user.language);
      try { localStorage.setItem(STORAGE_KEY, user.language); } catch { /* ignore */ }
    }
  }, [hydrated, user, load]);

  const setLang = useCallback((code: LangCode) => {
    void load(code);
    try { localStorage.setItem(STORAGE_KEY, code); } catch { /* ignore */ }
    const { token, user: current } = useAuthStore.getState();
    if (token && current) {
      useAuthStore.getState().login(token, { ...current, language: code });
      api.patch('/auth/me', { language: code }).catch(() => undefined); // best effort: the choice still works locally
    }
  }, [load]);

  const t = useCallback((key: string, vars?: Vars) => {
    return fill(messages[key] ?? (en as Messages)[key] ?? key, vars);
  }, [messages]);

  const value = useMemo(() => ({ lang, t, setLang }), [lang, t, setLang]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** The current language, `t()` and `setLang()`. */
export const useI18n = () => useContext(I18nContext);
/** Shorthand for components that only need translations. */
export const useT = () => useContext(I18nContext).t;
