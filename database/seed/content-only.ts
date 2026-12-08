/** Seeds only services, FAQs and testimonials (safe to run any time): `npm run db:seed:content` from /backend. */
import { PrismaClient } from '@prisma/client';
import { seedContent } from './content';

const prisma = new PrismaClient();
seedContent(prisma)
  .then(async () => console.log(`Content ready: ${await prisma.serviceType.count()} services, ${await prisma.faq.count()} FAQs, ${await prisma.testimonial.count()} testimonials, ${await prisma.skill.count()} skills`))
  .finally(() => prisma.$disconnect());
