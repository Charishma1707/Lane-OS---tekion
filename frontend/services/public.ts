/** Public website content (/public): services, FAQs and testimonials in the chosen language. */
import { api } from '@/lib/api';

export interface PublicService { id: string; code: string; name: string; description: string; category: string; durationMin: number; priceFromInr: number; safetyCritical: boolean }
export interface PublicFaq { id: string; question: string; answer: string }
export interface PublicTestimonial { id: string; quote: string; authorName: string; authorRole: string; rating: number }

/** Website content. It lives in the database and arrives already translated into the requested language. */
export const publicService = {
  services: (lang: string) => api.get<PublicService[]>(`/public/services?lang=${lang}`),
  faqs: (lang: string) => api.get<PublicFaq[]>(`/public/faqs?lang=${lang}`),
  testimonials: (lang: string) => api.get<PublicTestimonial[]>(`/public/testimonials?lang=${lang}`),
};
