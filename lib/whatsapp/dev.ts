import type { SendOtpParams, SendOtpResult, WhatsAppProvider } from "./types";

/**
 * Dev provider — no external calls.
 * Prints the OTP to the server console AND returns it to the caller so the UI
 * can show a clearly marked "DEV MODE" banner.
 */
export class DevWhatsAppProvider implements WhatsAppProvider {
  readonly name = "dev" as const;

  async sendOtp(params: SendOtpParams): Promise<SendOtpResult> {
    const minutes = Math.round(params.ttlSeconds / 60);
    // eslint-disable-next-line no-console
    console.log(
      `\n[DEV MODE · WhatsApp] OTP for ${params.to}: ${params.code} (valid ${minutes} min)\n`
    );
    return { devOtp: params.code };
  }
}
