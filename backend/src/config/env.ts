/**
 * Single place where environment variables are read and validated.
 * Failing fast at boot is easier to debug than a missing variable deep inside a request.
 */
import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  UPLOAD_DIR: z.string().default('uploads'),
  PUBLIC_API_URL: z.string().default('http://localhost:4000'),
  APP_URL: z.string().default('http://localhost:3000'), // the website; used in invitation links

  // File storage: 'local' writes to UPLOAD_DIR (fine for development); 'supabase' uses Supabase Storage (needed in production,
  // because hosting disks are wiped on every deploy). Switching is only a matter of these variables.
  STORAGE_DRIVER: z.enum(['local', 'supabase']).default('local'),
  SUPABASE_URL: z.string().optional(),
  SUPABASE_SERVICE_KEY: z.string().optional(), // server only: never expose it to the browser
  SUPABASE_BUCKET: z.string().default('laneos-files'),

  // AI service (Python) the backend talks to over REST
  AI_SERVICE_URL: z.string().default('http://localhost:8000'),
  AI_SERVICE_TIMEOUT_MS: z.coerce.number().default(60_000),
  AI_SERVICE_API_KEY: z.string().optional(),

  // Demo clock for demonstrations. A value >= 0 pins "now" to that minute of the IST day
  // (so the demo works at any real time); set -1 to use the real clock.
  SIM_NOW_MINUTE: z.coerce.number().default(660),

  // Gmail SMTP (optional: without it emails are logged as SKIPPED)
  SMTP_HOST: z.string().default('smtp.gmail.com'),
  SMTP_PORT: z.coerce.number().default(465),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  // Optional developer account, created by `npm run developer:create`. Checked by that script only (utils/developerSettings),
  // so a mistake here never stops the server.
  DEVELOPER_EMAIL: z.string().optional(),
  DEVELOPER_PASSWORD: z.string().optional(),
  // Optional first admin, created by `npm run admin:create` (there is never a public admin signup)
  ADMIN_EMAIL: z.string().email().optional(),
  ADMIN_PASSWORD: z.string().min(10).optional(),
  ADMIN_NAME: z.string().default('Administrator'),
  // Road distance and travel time (OpenRouteService). Without a key an estimate is used and labelled as one.
  ORS_API_KEY: z.string().optional(),
  ORS_BASE_URL: z.string().default('https://api.heigit.org/openrouteservice'),
  EMAIL_FROM: z.string().default('LaneOS <no-reply@laneos.dev>'),
  // Service reminders. The daily run is off unless switched on, so a laptop never messages customers by itself.
  REMINDERS_AUTO_RUN: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  REMINDERS_RUN_HOUR_IST: z.coerce.number().min(0).max(23).default(9),
  REMINDERS_MAX_SENDS: z.coerce.number().min(1).default(40), // customers messaged per run at most
  // Placeholder addresses (seeded sample customers) get the message in the app only, never by email.
  REMINDERS_NO_EMAIL_DOMAINS: z.string().default('example.in,example.com,example.org'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const isProduction = env.NODE_ENV === 'production';
