import type { PrismaClient } from '@prisma/client';

/** Reads website and service content. Admin editing is added in the admin console phase. */
export class ContentRepository {
  constructor(private readonly db: PrismaClient) {}

  services() {
    return this.db.serviceType.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
  }
  skills() {
    return this.db.skill.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
  }
  faqs() {
    return this.db.faq.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } });
  }
  testimonials() {
    return this.db.testimonial.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } });
  }
}
