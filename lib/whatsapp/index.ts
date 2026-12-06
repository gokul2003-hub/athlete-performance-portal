import { DevWhatsAppProvider } from "./dev";
import { MetaWhatsAppProvider } from "./meta";
import { TwilioWhatsAppProvider } from "./twilio";
import type { WhatsAppProvider } from "./types";

export type { WhatsAppProvider, SendOtpParams, SendOtpResult } from "./types";

let cached: WhatsAppProvider | null = null;

/**
 * Selected by env WHATSAPP_PROVIDER: meta | twilio | dev.
 *
 * Fails CLOSED (BUG-001):
 *  - `twilio` requires TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN +
 *    TWILIO_WHATSAPP_FROM + TWILIO_CONTENT_SID (approved Content Template);
 *    missing/malformed config throws a clear error — NO silent fallback to dev.
 *  - production: the provider must be set explicitly to "meta" or "twilio";
 *    "dev" additionally requires the explicit ALLOW_DEV_OTP=1 opt-in (used by
 *    the local demo / e2e suite). Missing or unknown values throw instead of
 *    silently falling back to the dev provider that echoes OTPs in responses.
 *  - development: defaults to "dev" when unset; unknown values still throw so
 *    a typo can never quietly enable OTP echo.
 */
export function getWhatsAppProvider(): WhatsAppProvider {
  if (cached) return cached;
  const isProd = process.env.NODE_ENV === "production";
  const choice = (process.env.WHATSAPP_PROVIDER ?? "").toLowerCase().trim();

  const allowDev = (): WhatsAppProvider => {
    if (isProd && process.env.ALLOW_DEV_OTP !== "1") {
      throw new Error(
        'WHATSAPP_PROVIDER="dev" is not allowed in production. ' +
          'Set WHATSAPP_PROVIDER to "meta" or "twilio", or explicitly opt in with ALLOW_DEV_OTP="1" for demo/e2e runs only.'
      );
    }
    return new DevWhatsAppProvider();
  };

  if (!choice) {
    if (isProd) {
      throw new Error(
        'WHATSAPP_PROVIDER must be set explicitly in production to "meta" or "twilio".'
      );
    }
    cached = new DevWhatsAppProvider(); // dev-only default
    return cached;
  }

  switch (choice) {
    case "meta":
      cached = new MetaWhatsAppProvider();
      break;
    case "twilio":
      cached = new TwilioWhatsAppProvider();
      break;
    case "dev":
      cached = allowDev();
      break;
    default:
      throw new Error(
        `Unknown WHATSAPP_PROVIDER "${choice}". Use "meta", "twilio" or "dev".`
      );
  }
  return cached;
}

/** Test helper. */
export function resetWhatsAppProvider(): void {
  cached = null;
}
