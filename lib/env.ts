import { z } from "zod";

/**
 * Startup environment validation (zod). Fails closed with a clear error that
 * names missing keys — NEVER prints secret values. Logs the active provider.
 *
 * NOTE: this module is imported by `instrumentation.ts` which Next bundles for
 * BOTH nodejs and edge runtimes. It must stay dependency-light: NO `twilio`
 * import (Node-only) and NO `@/lib/whatsapp` import — provider CONSTRUCTION is
 * still done fail-closed by `getWhatsAppProvider()` in nodejs route handlers.
 */
const providerSchema = z.enum(["dev", "meta", "twilio"]);

const TWILIO_REQUIRED = ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_WHATSAPP_FROM", "TWILIO_CONTENT_SID"] as const;

export const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
    SESSION_SECRET: z
      .string()
      .min(32, "SESSION_SECRET is required and must be at least 32 characters"),
    WHATSAPP_PROVIDER: providerSchema.optional(),
    ALLOW_DEV_OTP: z.string().optional(),
    // Twilio keys may be empty strings; they're REQUIRED (non-empty) only when
    // provider==="twilio" (checked below). Keeps dev/meta startup unaffected.
    TWILIO_ACCOUNT_SID: z.string().optional(),
    TWILIO_AUTH_TOKEN: z.string().optional(),
    TWILIO_WHATSAPP_FROM: z.string().optional(),
    TWILIO_CONTENT_SID: z.string().optional(),
  })
  .passthrough();

export type ValidatedEnv = z.infer<typeof envSchema>;

function nonEmpty(v: string | undefined): boolean {
  return typeof v === "string" && v.trim().length > 0;
}

/** Validate process env. Throws a clear config error; never prints secrets. */
export function validateEnv(env: NodeJS.ProcessEnv = process.env): {
  provider: string;
  env: ValidatedEnv;
} {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("; ");
    throw new Error(`[env] invalid configuration: ${issues}`);
  }

  const data = parsed.data;
  const isProd = data.NODE_ENV === "production";
  const choice = (data.WHATSAPP_PROVIDER ?? "").toLowerCase().trim();

  // Provider selection — mirrors lib/whatsapp factory rules, no silent dev fallback.
  let provider: string;
  if (!choice) {
    if (isProd) {
      throw new Error('[env] WHATSAPP_PROVIDER must be set explicitly in production to "meta" or "twilio".');
    }
    provider = "dev";
  } else if (choice === "dev" || choice === "meta" || choice === "twilio") {
    provider = choice;
  } else {
    throw new Error(`[env] Unknown WHATSAPP_PROVIDER. Use "meta", "twilio" or "dev".`);
  }

  if (provider === "dev" && isProd && data.ALLOW_DEV_OTP !== "1") {
    throw new Error(
      '[env] WHATSAPP_PROVIDER="dev" is not allowed in production without explicit ALLOW_DEV_OTP="1".'
    );
  }

  // Missing env vars → clear config error (no silent fallback).
  if (provider === "twilio") {
    const missing = TWILIO_REQUIRED.filter((k) => !nonEmpty(env[k]));
    if (missing.length > 0) {
      throw new Error(`[env] Twilio WhatsApp configuration error: missing ${missing.join(", ")}.`);
    }
    if ((env.TWILIO_CONTENT_SID ?? "").trim().length > 0 && !(env.TWILIO_CONTENT_SID ?? "").trim().startsWith("HX")) {
      throw new Error('[env] TWILIO_CONTENT_SID must start with "HX".');
    }
  }

  return { provider, env: data };
}
