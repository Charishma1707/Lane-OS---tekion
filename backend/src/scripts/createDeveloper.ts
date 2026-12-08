/**
 * Creates (or resets the password of) the developer account from environment variables.
 * There is no public developer signup; this script is the only way such an account appears.
 *   DEVELOPER_EMAIL=you@company.com DEVELOPER_PASSWORD='a-long-password' npm run developer:create
 */
import { env } from '../config/env';
import { prisma } from '../database/prisma';
import { buildContainer } from '../container';
import { readDeveloperSettings } from '../utils/developerSettings';

async function main() {
  const settings = readDeveloperSettings(env);
  if (!settings.ok) throw new Error(settings.problem);
  const { services } = buildContainer();
  const developer = await services.auth.ensureDeveloper(settings.email, settings.password, 'Developer');
  console.log(`Developer ready: ${developer.email}`);
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
