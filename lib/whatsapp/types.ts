export type SendOtpParams = {
  /** E.164 destination, e.g. +919876543210 */
  to: string;
  code: string;
  ttlSeconds: number;
};

export type SendOtpResult = {
  /**
   * Twilio message SID (starts with "SM"). The OTP is considered sent ONLY
   * after the provider returns a message SID; otherwise the provider throws
   * and the caller deletes the dangling OTP. Never logged / never sent to UI.
   */
  messageSid?: string;
  /**
   * Only ever returned by the dev provider (and only surfaced in a clearly
   * marked "DEV MODE" banner) so e2e/manual testing needs no real WhatsApp.
   * Never returned for twilio/meta.
   */
  devOtp?: string;
};

export interface WhatsAppProvider {
  readonly name: "meta" | "twilio" | "dev";
  sendOtp(params: SendOtpParams): Promise<SendOtpResult>;
}
