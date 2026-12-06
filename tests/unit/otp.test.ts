import { describe, expect, it } from "vitest";
import {
  evaluateOtp,
  evaluateSend,
  generateOtpCode,
  hashOtp,
  newSalt,
  type OtpRecord,
} from "@/lib/otp";
import {
  OTP_MAX_ATTEMPTS,
  OTP_MAX_SENDS_PER_HOUR,
  OTP_RESEND_COOLDOWN_SECONDS,
  OTP_TTL_SECONDS,
} from "@/lib/constants";

function record(overrides: Partial<OtpRecord> = {}, code = "123456", salt = "salty"): OtpRecord {
  return {
    codeHash: hashOtp(code, salt),
    salt,
    expiresAt: new Date(Date.now() + OTP_TTL_SECONDS * 1000),
    attempts: 0,
    consumedAt: null,
    ...overrides,
  };
}

describe("generateOtpCode / hashOtp", () => {
  it("generates a 6-digit numeric code", () => {
    const code = generateOtpCode();
    expect(code).toMatch(/^\d{6}$/);
  });

  it("generates distinct codes", () => {
    const codes = new Set(Array.from({ length: 20 }, () => generateOtpCode()));
    expect(codes.size).toBeGreaterThan(1);
  });

  it("hashes deterministically for the same salt and differently per salt", () => {
    expect(hashOtp("123456", "a")).toBe(hashOtp("123456", "a"));
    expect(hashOtp("123456", "a")).not.toBe(hashOtp("123456", "b"));
    expect(hashOtp("123456", "a")).not.toBe(hashOtp("654321", "a"));
    expect(hashOtp("123456", "a")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("produces unique salts", () => {
    expect(newSalt()).not.toBe(newSalt());
  });
});

describe("evaluateOtp", () => {
  const now = new Date("2026-01-01T10:00:00.000Z");

  it("accepts the correct code before expiry", () => {
    expect(evaluateOtp(record({}, "123456", "s"), "123456", now)).toBe("ok");
  });

  it("rejects a wrong code", () => {
    expect(evaluateOtp(record({}, "123456", "s"), "000000", now)).toBe("failed");
  });

  it("rejects an expired code (5-minute TTL)", () => {
    // record that expires exactly 299s after `now`
    const soon: OtpRecord = record(
      { expiresAt: new Date(now.getTime() + (OTP_TTL_SECONDS - 1) * 1000) },
      "123456",
      "s"
    );
    // before expiry -> ok
    expect(
      evaluateOtp(soon, "123456", new Date(now.getTime() + (OTP_TTL_SECONDS - 2) * 1000))
    ).toBe("ok");
    // at expiry moment -> failed (expiry is inclusive)
    expect(
      evaluateOtp(soon, "123456", new Date(now.getTime() + (OTP_TTL_SECONDS - 1) * 1000))
    ).toBe("failed");
    // long after expiry -> failed
    expect(evaluateOtp(soon, "123456", new Date(now.getTime() + 600_000))).toBe("failed");
  });

  it("rejects an already-consumed (single-use) code", () => {
    const consumed = record({ consumedAt: now }, "123456", "s");
    expect(evaluateOtp(consumed, "123456", now)).toBe("failed");
  });

  it("flags max_attempts once the attempt budget is exhausted", () => {
    const atLimit = record({ attempts: OTP_MAX_ATTEMPTS }, "123456", "s");
    expect(evaluateOtp(atLimit, "123456", now)).toBe("max_attempts");
    const belowLimit = record({ attempts: OTP_MAX_ATTEMPTS - 1 }, "123456", "s");
    expect(evaluateOtp(belowLimit, "123456", now)).toBe("ok");
  });

  it("does not leak attempt status for expired records", () => {
    const expired = record(
      { expiresAt: new Date(now.getTime() - 1000), attempts: OTP_MAX_ATTEMPTS },
      "123456",
      "s"
    );
    expect(evaluateOtp(expired, "123456", now)).toBe("failed");
  });
});

describe("evaluateSend — cooldown & hourly limits", () => {
  const now = new Date("2026-01-01T10:00:00.000Z");

  it("allows the very first send", () => {
    expect(
      evaluateSend({ now, newestOtp: null, sendsInLastHour: 0 })
    ).toEqual({ allowed: true });
  });

  it("blocks a resend inside the 30s cooldown", () => {
    const newest = { createdAt: new Date(now.getTime() - 10_000), consumedAt: null };
    const decision = evaluateSend({ now, newestOtp: newest, sendsInLastHour: 1 });
    expect(decision.allowed).toBe(false);
    if (!decision.allowed) {
      expect(decision.reason).toBe("cooldown");
      expect(decision.retryAfterSeconds).toBeGreaterThan(0);
      expect(decision.retryAfterSeconds).toBeLessThanOrEqual(
        OTP_RESEND_COOLDOWN_SECONDS
      );
    }
  });

  it("allows a resend after the cooldown elapses", () => {
    const newest = {
      createdAt: new Date(now.getTime() - (OTP_RESEND_COOLDOWN_SECONDS + 1) * 1000),
      consumedAt: null,
    };
    expect(evaluateSend({ now, newestOtp: newest, sendsInLastHour: 1 })).toEqual({
      allowed: true,
    });
  });

  it("allows an immediate resend once the previous OTP was consumed (verified)", () => {
    const newest = { createdAt: new Date(now.getTime() - 1000), consumedAt: now };
    expect(evaluateSend({ now, newestOtp: newest, sendsInLastHour: 1 })).toEqual({
      allowed: true,
    });
  });

  it("blocks when the hourly budget is exhausted", () => {
    const decision = evaluateSend({
      now,
      newestOtp: null,
      sendsInLastHour: OTP_MAX_SENDS_PER_HOUR,
    });
    expect(decision.allowed).toBe(false);
    if (!decision.allowed) expect(decision.reason).toBe("hourly_limit");
  });

  it("hourly limit takes precedence over cooldown", () => {
    const decision = evaluateSend({
      now,
      newestOtp: { createdAt: new Date(now.getTime() - 1000), consumedAt: null },
      sendsInLastHour: OTP_MAX_SENDS_PER_HOUR,
    });
    expect(decision.allowed).toBe(false);
    if (!decision.allowed) expect(decision.reason).toBe("hourly_limit");
  });

  it("allows sends just under the hourly budget", () => {
    expect(
      evaluateSend({
        now,
        newestOtp: null,
        sendsInLastHour: OTP_MAX_SENDS_PER_HOUR - 1,
      })
    ).toEqual({ allowed: true });
  });
});
