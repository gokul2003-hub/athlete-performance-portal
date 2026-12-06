import { beforeEach, describe, expect, it, vi } from "vitest";
import { TwilioWhatsAppProvider } from "@/lib/whatsapp/twilio";
import { normalizeE164, toWhatsAppAddress } from "@/lib/whatsapp/address";

// Mock the `twilio` package: `twilio(sid, token, opts)` → { messages.create }
const { createMock, twilioCtor } = vi.hoisted(() => ({
  createMock: vi.fn(),
  twilioCtor: vi.fn((..._args: unknown[]) => undefined),
}));

vi.mock("twilio", () => ({
  default: (sid: string, token: string, opts?: unknown) => {
    twilioCtor(sid, token, opts);
    return { messages: { create: createMock } };
  },
}));

const ENV = {
  TWILIO_ACCOUNT_SID: "ACtest",
  TWILIO_AUTH_TOKEN: "secret-token",
  TWILIO_WHATSAPP_FROM: "whatsapp:+17372212163",
  TWILIO_CONTENT_SID: "HXapproved",
};

const OTP = "482915";

beforeEach(() => {
  createMock.mockReset();
  twilioCtor.mockClear();
  Object.assign(process.env, ENV);
});

describe("toWhatsAppAddress / normalizeE164", () => {
  it("normalizes bare 10-digit Indian numbers to +91 E.164", () => {
    expect(normalizeE164("9876543210")).toBe("+919876543210");
    expect(toWhatsAppAddress("9876543210")).toBe("whatsapp:+919876543210");
  });

  it("keeps full E.164 numbers", () => {
    expect(toWhatsAppAddress("+919876543210")).toBe("whatsapp:+919876543210");
    expect(toWhatsAppAddress("919876543210")).toBe("whatsapp:+919876543210");
    expect(toWhatsAppAddress("+17372212163")).toBe("whatsapp:+17372212163");
  });

  it("adds the whatsapp: scheme EXACTLY once (no whatsapp:whatsapp:)", () => {
    expect(toWhatsAppAddress("whatsapp:+919876543210")).toBe("whatsapp:+919876543210");
    expect(toWhatsAppAddress("whatsapp:919876543210")).toBe("whatsapp:+919876543210");
    expect(toWhatsAppAddress("whatsapp:whatsapp:+919876543210")).toBe("whatsapp:+919876543210");
    expect(toWhatsAppAddress("WHATSAPP:+17372212163")).toBe("whatsapp:+17372212163");
  });

  it("strips spaces/parens/dashes", () => {
    expect(toWhatsAppAddress("+91 98765 43210")).toBe("whatsapp:+919876543210");
    expect(toWhatsAppAddress("(987) 654-3210")).toBe("whatsapp:+919876543210");
  });

  it("rejects garbage", () => {
    expect(() => toWhatsAppAddress("not-a-number")).toThrow(/E.164/);
    expect(() => toWhatsAppAddress("")).toThrow(/E.164/);
  });
});

describe("TwilioWhatsAppProvider — Approved Content Template (ContentSid)", () => {
  it("sends with contentSid + contentVariables {{1}}=OTP and NO body", async () => {
    createMock.mockResolvedValue({ sid: "SM1234567890", status: "queued" });

    const res = await new TwilioWhatsAppProvider().sendOtp({ to: "+919876543210", code: OTP, ttlSeconds: 300 });

    expect(createMock).toHaveBeenCalledTimes(1);
    const arg = createMock.mock.calls[0]?.[0] as Record<string, unknown>;

    // Content template, exactly once-prefixed addresses, no free-form body.
    expect(arg.contentSid).toBe(ENV.TWILIO_CONTENT_SID);
    expect(arg.from).toBe("whatsapp:+17372212163");
    expect(arg.to).toBe("whatsapp:+919876543210");
    expect(arg).not.toHaveProperty("body"); // no `body` when contentSid is used
    expect(arg.body).toBeUndefined();

    // Variable "1" = OTP ({{1}} in the approved template); JSON string.
    expect(typeof arg.contentVariables).toBe("string");
    expect(JSON.parse(arg.contentVariables as string)).toEqual({ "1": OTP });

    // Authenticated client constructed from env (secrets never logged/printed).
    expect(twilioCtor).toHaveBeenCalledWith(ENV.TWILIO_ACCOUNT_SID, ENV.TWILIO_AUTH_TOKEN, expect.objectContaining({ timeout: expect.any(Number) }));

    // Marked sent ONLY after a message SID is returned.
    expect(res.messageSid).toBe("SM1234567890");
  });

  it("FROM `whatsapp:` scheme is added exactly once (already-prefixed input)", async () => {
    process.env.TWILIO_WHATSAPP_FROM = "whatsapp:+17372212163";
    createMock.mockResolvedValue({ sid: "SM1", status: "queued" });
    await new TwilioWhatsAppProvider().sendOtp({ to: "whatsapp:+919876543210", code: OTP, ttlSeconds: 300 });
    const arg = createMock.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(arg.from).toBe("whatsapp:+17372212163");
    expect(arg.to).toBe("whatsapp:+919876543210");
  });

  it("throws (not marked sent) when Twilio returns no message SID", async () => {
    createMock.mockResolvedValue({ status: "queued" }); // no sid
    await expect(
      new TwilioWhatsAppProvider().sendOtp({ to: "+919876543210", code: OTP, ttlSeconds: 300 })
    ).rejects.toThrow();
  });

  it("throws a clear config error when required Twilio env vars are missing", () => {
    for (const k of Object.keys(ENV)) delete (process.env as Record<string, string | undefined>)[k];
    expect(() => new TwilioWhatsAppProvider()).toThrow(/Twilio WhatsApp configuration error: missing/);
  });

  it("propagates provider failure as a clean error WITHOUT leaking the OTP", async () => {
    const twilioErr = Object.assign(new Error("The template ... 63016 ..."), { code: 63016, status: 400 });
    createMock.mockRejectedValue(twilioErr);
    let caught: unknown;
    try {
      await new TwilioWhatsAppProvider().sendOtp({ to: "+919876543210", code: OTP, ttlSeconds: 300 });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(Error);
    const msg = (caught as Error).message;
    expect(msg).not.toContain(OTP); // never leak the OTP
    expect(msg).toContain("63016"); // code surfaced for server logs
    expect(JSON.stringify(caught)).not.toContain(OTP);
  });
});
