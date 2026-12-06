import Twilio from "twilio";
import type { SendOtpParams, SendOtpResult, WhatsAppProvider } from "./types";
import { toWhatsAppAddress } from "./address";

/**
 * Twilio WhatsApp — PRODUCTION-GRADE, Approved Content Template delivery.
 *
 * NOT sandbox free-form, NOT a free-form `Body`. Messages are sent with an
 * approved **Content Template** via `contentSid` + `contentVariables`:
 *
 *   client.messages.create({
 *     from: TWILIO_WHATSAPP_FROM,        // whatsapp:+17372212163 (exactly once)
 *     to:   `whatsapp:${e164}`,          // whatsapp:+91XXXXXXXXXX (exactly once)
 *     contentSid: TWILIO_CONTENT_SID,    // HX… (approved template)
 *     contentVariables: JSON.stringify({ "1": otp }),   // {{1}} = OTP code
 *   })                                   // NOTE: no `body` when contentSid is used
 *
 * Required env (missing → clear config error; NO silent fallback to dev):
 *   TWILIO_ACCOUNT_SID   (AC…)
 *   TWILIO_AUTH_TOKEN
 *   TWILIO_WHATSAPP_FROM (whatsapp:+17372212163 — production number, NOT sandbox)
 *   TWILIO_CONTENT_SID   (HX… — approved Twilio Content Template, var {{1}}=OTP)
 *
 * OTP SENT ONLY AFTER SID: `sendOtp` resolves only after Twilio returns a
 * message SID; any failure throws and the caller deletes the dangling OTP.
 * The OTP code is NEVER logged and NEVER returned in any error.
 *
 * Template type: use a Twilio **Authentication** template (they allow variable
 * {{1}} in a WhatsApp auth message). Variable key "1" maps to {{1}}; if your
 * template was created with a differently named variable, mirror that key.
 */

type TwilioConfig = {
  accountSid: string;
  authToken: string;
  from: string;
  contentSid: string;
};

/** Known Twilio WhatsApp error codes → human explanation (for server logs). */
const TWILIO_CODE_HINTS: Record<string, string> = {
  "63016": "free-form outside the 24h window — use an approved Content Template (contentSid)",
  "63007": "sender/channel not found — check TWILIO_WHATSAPP_FROM + WhatsApp channel",
  "63015": "recipient not in sandbox allowlist — production sender requires no allowlist",
  "63049": "template/marketing rejected — check template approval & variables",
  "21608": "recipient number not valid / not WhatsApp-capable",
  "21211": "invalid 'To' number",
  "20003": "bad Twilio credentials (TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN)",
};

function readTwilioConfig(): TwilioConfig {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim() ?? "";
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim() ?? "";
  const fromRaw = process.env.TWILIO_WHATSAPP_FROM?.trim() ?? "";
  const contentSid = process.env.TWILIO_CONTENT_SID?.trim() ?? "";

  // Report which env NAMES are missing — never any secret values.
  const missing: string[] = [];
  if (!accountSid) missing.push("TWILIO_ACCOUNT_SID");
  if (!authToken) missing.push("TWILIO_AUTH_TOKEN");
  if (!fromRaw) missing.push("TWILIO_WHATSAPP_FROM");
  if (!contentSid) missing.push("TWILIO_CONTENT_SID");
  if (missing.length > 0) {
    throw new Error(
      `Twilio WhatsApp configuration error: missing ${missing.join(", ")}. ` +
        `Set them in .env (no silent fallback to dev). ` +
        `Required: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM (e.g. whatsapp:+17372212163), ` +
        `TWILIO_CONTENT_SID (approved Content Template HX…, variable {{1}} = OTP).`
    );
  }
  if (!contentSid.startsWith("HX")) {
    throw new Error(
      `Twilio WhatsApp configuration error: TWILIO_CONTENT_SID must start with "HX" (approved Content Template SID), got a malformed value.`
    );
  }

  // FROM gets the whatsapp: scheme EXACTLY once; normalize E.164 underneath.
  const from = toWhatsAppAddress(fromRaw);
  return { accountSid, authToken, from, contentSid };
}

type TwilioErrorInfo = { code: string | number | undefined; status: number | undefined; message: string };

function extractTwilioError(err: unknown): TwilioErrorInfo {
  if (err && typeof err === "object") {
    const e = err as { code?: string | number; status?: number; message?: string };
    return {
      code: e.code,
      status: e.status,
      message: typeof e.message === "string" ? e.message : "unknown Twilio error",
    };
  }
  return { code: undefined, status: undefined, message: err instanceof Error ? err.message : String(err) };
}

/** Remove any known secret/OTP substrings from a message (defence in depth). */
function scrub(text: string, secrets: Array<string | undefined>): string {
  let out = text;
  for (const s of secrets) {
    if (s && s.length >= 3) out = out.split(s).join("[redacted]");
  }
  return out;
}

/** Clean error: code + message only — never the OTP, never secrets. */
export class TwilioSendError extends Error {  readonly code: string | number | undefined;
  readonly status: number | undefined;
  constructor(info: TwilioErrorInfo) {
    const hint = info.code !== undefined ? TWILIO_CODE_HINTS[String(info.code)] : undefined;
    super(`Twilio WhatsApp send failed (code=${info.code ?? "n/a"}): ${info.message}${hint ? ` [${hint}]` : ""}`);
    this.name = "TwilioSendError";
    this.code = info.code;
    this.status = info.status;
  }
}

export class TwilioWhatsAppProvider implements WhatsAppProvider {
  readonly name = "twilio" as const;

  /** Fail closed at selection time: missing/malformed config throws a clear error. */
  constructor() {
    readTwilioConfig();
  }

  async sendOtp(params: SendOtpParams): Promise<SendOtpResult> {
    const config = readTwilioConfig();
    const client = Twilio(config.accountSid, config.authToken, { timeout: 10_000 });

    const to = toWhatsAppAddress(params.to); // whatsapp:+91XXXXXXXXXX, exactly once
    const contentVariables = JSON.stringify({ "1": params.code }); // {{1}} = OTP

    try {
      const message = await client.messages.create({
        from: config.from,
        to,
        contentSid: config.contentSid,
        contentVariables,
        // NOTE: no `body` when using contentSid (approved template supplies text).
      });

      // OTP is marked sent ONLY after Twilio returns a message SID.
      if (!message || !message.sid) {
        throw new TwilioSendError({ code: undefined, status: undefined, message: "no message SID returned" });
      }

      // eslint-disable-next-line no-console
      console.log(
        `[twilio] WhatsApp template queued: sid=${message.sid} status=${message.status ?? "unknown"} to=${to}` // no OTP
      );
      return { messageSid: message.sid };
    } catch (err) {
      const info = extractTwilioError(err);
      // Scrub secrets + OTP from anything we log or surface (never print them).
      info.message = scrub(info.message, [config.accountSid, config.authToken, params.code, config.contentSid]);
      // eslint-disable-next-line no-console
      console.error(
        `[twilio] WhatsApp send failed: code=${info.code ?? "n/a"} status=${info.status ?? "n/a"} message=${info.message}`
      );
      throw new TwilioSendError(info);
    }
  }
}

/** Exported for tests + `npm run test:whatsapp`. */
export { readTwilioConfig, TWILIO_CODE_HINTS };
