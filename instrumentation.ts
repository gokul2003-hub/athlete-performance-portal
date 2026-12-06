/**
 * Next.js instrumentation hook — runs ONCE on server start (nodejs runtime).
 * Fails closed on invalid configuration and logs the active provider
 * (never any secret values).
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { validateEnv } = await import("./lib/env");
  const { provider } = validateEnv();
  // eslint-disable-next-line no-console
  console.log(`[env] configuration validated - active WhatsApp provider: ${provider}`);
}
