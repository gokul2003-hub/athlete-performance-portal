import { afterEach, describe, expect, it } from "vitest";
import { getWhatsAppProvider, resetWhatsAppProvider } from "@/lib/whatsapp";

type EnvKey =
  | "NODE_ENV"
  | "WHATSAPP_PROVIDER"
  | "ALLOW_DEV_OTP"
  | "TWILIO_ACCOUNT_SID"
  | "TWILIO_AUTH_TOKEN"
  | "TWILIO_WHATSAPP_FROM"
  | "TWILIO_CONTENT_SID";

const TWILIO_ENV = {
  TWILIO_ACCOUNT_SID: "ACtest00000000000000000000000000000",
  TWILIO_AUTH_TOKEN: "test-auth-token-not-a-real-secret",
  TWILIO_WHATSAPP_FROM: "whatsapp:+17372212163",
  TWILIO_CONTENT_SID: "HX00000000000000000000000000000000",
} as const;

/**
 * Runs `fn` with the given provider env ("" = treated as unset by the factory),
 * restoring the previous values afterwards. BUG-001: the provider must fail
 * closed — a typo or missing value must never fall back to the dev provider
 * that echoes OTPs in API responses.
 */
function withEnv(overrides: Partial<Record<EnvKey, string>>, fn: () => void): void {
  const keys: EnvKey[] = [
    "NODE_ENV",
    "WHATSAPP_PROVIDER",
    "ALLOW_DEV_OTP",
    "TWILIO_ACCOUNT_SID",
    "TWILIO_AUTH_TOKEN",
    "TWILIO_WHATSAPP_FROM",
    "TWILIO_CONTENT_SID",
  ];
  const env = process.env as Record<string, string | undefined>;
  const saved = new Map(keys.map((k) => [k, env[k]] as const));
  try {
    resetWhatsAppProvider();
    for (const [k, v] of Object.entries(overrides)) env[k] = v;
    fn();
  } finally {
    for (const k of keys) {
      const v = saved.get(k);
      if (v === undefined) delete env[k];
      else env[k] = v;
    }
    resetWhatsAppProvider();
  }
}

describe("getWhatsAppProvider (fails closed — BUG-001)", () => {
  afterEach(() => resetWhatsAppProvider());

  it("throws in production when WHATSAPP_PROVIDER is unset", () => {
    withEnv({ NODE_ENV: "production", WHATSAPP_PROVIDER: "", ALLOW_DEV_OTP: "" }, () => {
      expect(() => getWhatsAppProvider()).toThrow(/must be set explicitly in production/);
    });
  });

  it("throws in production for the dev provider without ALLOW_DEV_OTP", () => {
    withEnv({ NODE_ENV: "production", WHATSAPP_PROVIDER: "dev", ALLOW_DEV_OTP: "" }, () => {
      expect(() => getWhatsAppProvider()).toThrow(/not allowed in production/);
    });
  });

  it("returns the dev provider in production only with explicit ALLOW_DEV_OTP=1", () => {
    withEnv({ NODE_ENV: "production", WHATSAPP_PROVIDER: "dev", ALLOW_DEV_OTP: "1" }, () => {
      expect(getWhatsAppProvider().name).toBe("dev");
    });
  });

  it("throws for unknown provider values in every environment (no dev fallback)", () => {
    withEnv({ NODE_ENV: "test", WHATSAPP_PROVIDER: "whatsapp-legacy", ALLOW_DEV_OTP: "" }, () => {
      expect(() => getWhatsAppProvider()).toThrow(/Unknown WHATSAPP_PROVIDER/);
    });
    withEnv({ NODE_ENV: "production", WHATSAPP_PROVIDER: "WHATSAPP-LEGACY", ALLOW_DEV_OTP: "" }, () => {
      expect(() => getWhatsAppProvider()).toThrow(/Unknown WHATSAPP_PROVIDER/);
    });
    // Even with the dev opt-in granted, an unknown value must not resolve to dev.
    withEnv({ NODE_ENV: "test", WHATSAPP_PROVIDER: "legacy", ALLOW_DEV_OTP: "1" }, () => {
      expect(() => getWhatsAppProvider()).toThrow(/Unknown WHATSAPP_PROVIDER/);
    });
  });

  it("defaults to dev only outside production when unset", () => {
    withEnv({ NODE_ENV: "test", WHATSAPP_PROVIDER: "", ALLOW_DEV_OTP: "" }, () => {
      expect(getWhatsAppProvider().name).toBe("dev");
    });
    withEnv({ NODE_ENV: "development", WHATSAPP_PROVIDER: "", ALLOW_DEV_OTP: "" }, () => {
      expect(getWhatsAppProvider().name).toBe("dev");
    });
  });

  it("selects meta in production when selected explicitly", () => {
    withEnv({ NODE_ENV: "production", WHATSAPP_PROVIDER: "meta", ALLOW_DEV_OTP: "" }, () => {
      expect(getWhatsAppProvider().name).toBe("meta");
    });
  });

  // ---- Twilio (this task) -------------------------------------------------
  it("selects twilio when WHATSAPP_PROVIDER=twilio AND full config is present", () => {
    withEnv({ NODE_ENV: "production", WHATSAPP_PROVIDER: "twilio", ALLOW_DEV_OTP: "", ...TWILIO_ENV }, () => {
      expect(getWhatsAppProvider().name).toBe("twilio");
    });
    withEnv({ NODE_ENV: "test", WHATSAPP_PROVIDER: " twilio ", ALLOW_DEV_OTP: "", ...TWILIO_ENV }, () => {
      expect(getWhatsAppProvider().name).toBe("twilio");
    });
  });

  it("throws a clear config error for twilio when any required env var is missing", () => {
    const required = Object.keys(TWILIO_ENV) as Array<keyof typeof TWILIO_ENV>;
    for (const drop of required) {
      const env = { ...TWILIO_ENV, [drop]: "" } as Record<string, string>;
      withEnv({ NODE_ENV: "production", WHATSAPP_PROVIDER: "twilio", ALLOW_DEV_OTP: "", ...env }, () => {
        expect(() => getWhatsAppProvider()).toThrow(/configuration error.*missing|missing .*configuration error|Twilio WhatsApp configuration error/i);
        expect(() => getWhatsAppProvider()).toThrow(new RegExp(drop));
      });
    }
  });

  it("throws when TWILIO_CONTENT_SID does not start with HX", () => {
    withEnv(
      { NODE_ENV: "production", WHATSAPP_PROVIDER: "twilio", ALLOW_DEV_OTP: "", ...TWILIO_ENV, TWILIO_CONTENT_SID: "NOPE123" },
      () => {
        expect(() => getWhatsAppProvider()).toThrow(/TWILIO_CONTENT_SID/);
      }
    );
  });

  it("caches the selected provider and resets via resetWhatsAppProvider", () => {
    withEnv({ NODE_ENV: "test", WHATSAPP_PROVIDER: "meta", ALLOW_DEV_OTP: "" }, () => {
      const first = getWhatsAppProvider();
      expect(getWhatsAppProvider()).toBe(first);
      resetWhatsAppProvider();
      const second = getWhatsAppProvider();
      expect(second).not.toBe(first);
      expect(second.name).toBe("meta");
    });
  });
});
