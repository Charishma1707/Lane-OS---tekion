/**
 * Whether the public demo account is offered (on the sign-in page, and as "Try the demo" on the home page).
 * Always on while developing; in a production build only when NEXT_PUBLIC_DEMO_LOGIN=true.
 * The defaults read process.env by name so Next.js can fill them in at build time.
 */
export function demoLoginEnabled(nodeEnv = process.env.NODE_ENV, flag = process.env.NEXT_PUBLIC_DEMO_LOGIN) {
  return nodeEnv !== 'production' || flag === 'true';
}
