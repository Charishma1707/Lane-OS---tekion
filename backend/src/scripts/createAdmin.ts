/**
 * Creates (or resets the password of) the first admin from environment variables.
 * There is no public admin signup; this script and the seed are the only ways an admin account appears.
 *   ADMIN_EMAIL=you@company.com ADMIN_PASSWORD='a-long-password' npm run admin:create
 */
import { env } from '../config/env';
import { prisma } from '../database/prisma';
import { buildContainer } from '../container';

async function main() {
  if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD) {
    throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (at least 10 characters) first.');
  }
  const { services } = buildContainer();
  const admin = await services.auth.ensureAdmin(env.ADMIN_EMAIL.toLowerCase(), env.ADMIN_PASSWORD, env.ADMIN_NAME);
  console.log(`Admin ready: ${admin.email}`);
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
