'use client';

import { useQuery } from '@tanstack/react-query';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { publicService, type PublicFaq, type PublicService, type PublicTestimonial } from '@/services/public';

interface Kinds { services: PublicService[]; faqs: PublicFaq[]; testimonials: PublicTestimonial[] }

/** Loads one kind of website content in the current language; refetches automatically when the language changes. */
export function usePublicContent<K extends keyof Kinds>(kind: K) {
  const { lang } = useI18n();
  return useQuery<Kinds[K]>({ queryKey: ['public', kind, lang], queryFn: () => publicService[kind](lang) as Promise<Kinds[K]>, staleTime: 60_000 });
}
