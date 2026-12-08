import type { AppLanguage } from '../config/languages';
import type { ContentRepository } from '../repositories/content.repository';

type Translations = Record<string, Record<string, string>>;

/**
 * Returns `row` with the listed text fields in the requested language.
 * Translations live in the row's `translations` JSON ({"hi": {"name": "..."}}). A missing translation falls back to
 * the English column, so a half-translated row is still complete.
 */
export function localise<T extends { translations: unknown }, K extends keyof T & string>(row: T, lang: AppLanguage, fields: K[]) {
  const translations = (row.translations ?? {}) as Translations;
  const local = lang === 'en' ? {} : translations[lang] ?? {};
  const { translations: _omit, ...rest } = row;
  const out: Record<string, unknown> = { ...rest };
  for (const field of fields) out[field] = local[field]?.trim() ? local[field] : row[field];
  return out as Omit<T, 'translations'>;
}

/** Public website content (services, FAQs, testimonials), always read from the database. */
export class ContentService {
  constructor(private readonly content: ContentRepository) {}

  /** Only customer-safe fields: internal data such as labour cost, bay type, required skill and part codes stays private. */
  async services(lang: AppLanguage) {
    return (await this.content.services()).map((row) => {
      const s = localise(row, lang, ['name', 'description', 'category']);
      return { id: s.id, code: s.code, name: s.name, description: s.description, category: s.category,
        durationMin: s.durationMin, priceFromInr: s.priceFromInr, safetyCritical: s.safetyCritical };
    });
  }
  async skills(lang: AppLanguage) {
    return (await this.content.skills()).map((row) => { const s = localise(row, lang, ['name']); return { code: s.code, name: s.name }; });
  }
  async faqs(lang: AppLanguage) {
    return (await this.content.faqs()).map((row) => {
      const f = localise(row, lang, ['question', 'answer']);
      return { id: f.id, question: f.question, answer: f.answer };
    });
  }
  async testimonials(lang: AppLanguage) {
    return (await this.content.testimonials()).map((row) => {
      const t = localise(row, lang, ['quote', 'authorRole']);
      return { id: t.id, quote: t.quote, authorName: t.authorName, authorRole: t.authorRole, rating: t.rating };
    });
  }
}
