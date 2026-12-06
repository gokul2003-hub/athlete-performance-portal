import type { SendOtpParams, SendOtpResult, WhatsAppProvider } from "./types";

/**
 * Meta WhatsApp Cloud API — sends an approved *authentication* template.
 *
 * Requirements:
 *  - META_WHATSAPP_TOKEN (permanent token or system user token)
 *  - META_WHATSAPP_PHONE_NUMBER_ID of the WhatsApp Business phone number
 *  - META_WHATSAPP_TEMPLATE: name of an approved authentication template whose
 *    first body parameter is the OTP (e.g. "athlete_otp" with text
 *    "Your Athlete Portal code is {{1}}. It expires in {{2}} minutes.")
 *
 * Docs: https://developers.facebook.com/docs/whatsapp/cloud-api/guides/send-message-templates
 */
export class MetaWhatsAppProvider implements WhatsAppProvider {
  readonly name = "meta" as const;

  async sendOtp(params: SendOtpParams): Promise<SendOtpResult> {
    const token = process.env.META_WHATSAPP_TOKEN;
    const phoneNumberId = process.env.META_WHATSAPP_PHONE_NUMBER_ID;
    const template = process.env.META_WHATSAPP_TEMPLATE || "athlete_otp";
    if (!token || !phoneNumberId) {
      throw new Error(
        "META_WHATSAPP_TOKEN and META_WHATSAPP_PHONE_NUMBER_ID are required for the meta provider"
      );
    }

    const res = await fetch(
      `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: params.to.replace(/^\+/, ""),
          type: "template",
          template: {
            name: template,
            language: { code: "en" },
            components: [
              {
                type: "body",
                parameters: [
                  { type: "text", text: params.code },
                  { type: "text", text: String(Math.round(params.ttlSeconds / 60)) },
                ],
              },
            ],
          },
        }),
        cache: "no-store",
        // Bound the call so a hanging upstream cannot hold the auth request
        // open for minutes (undici's default is ~5 minutes) — BUG-017.
        signal: AbortSignal.timeout(10_000),
      }
    );

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Meta WhatsApp API error ${res.status}: ${body.slice(0, 300)}`);
    }
    return {};
  }
}
