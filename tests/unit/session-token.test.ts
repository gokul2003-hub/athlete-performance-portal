import { describe, expect, it } from "vitest";
import { signSessionToken, verifySessionToken } from "@/lib/session-token";

const payload = {
  sub: "abc123",
  pid: "ATH-CHN-00001",
  role: "ADMIN" as const,
  mobile: "+919876543210",
  name: "Portal Admin",
  sv: 0,
};

describe("session tokens", () => {
  it("round-trips a valid session", async () => {
    const token = await signSessionToken(payload);
    const verified = await verifySessionToken(token);
    expect(verified).toEqual(payload);
  });

  it("carries the sessionVersion (sv) claim used for revocation", async () => {
    const token = await signSessionToken({ ...payload, sv: 7 });
    const verified = await verifySessionToken(token);
    expect(verified?.sv).toBe(7);
  });

  it("rejects a tampered token", async () => {
    const token = await signSessionToken(payload);
    const tampered = `${token.slice(0, -2)}aa`;
    expect(await verifySessionToken(tampered)).toBeNull();
  });

  it("rejects a token signed with a different secret", async () => {
    const original = process.env.SESSION_SECRET;
    const token = await signSessionToken(payload);
    process.env.SESSION_SECRET = "a-completely-different-secret-value";
    try {
      expect(await verifySessionToken(token)).toBeNull();
    } finally {
      if (original === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = original;
    }
  });

  it("fails closed when SESSION_SECRET is missing or shorter than 32 chars", async () => {
    const original = process.env.SESSION_SECRET;
    try {
      process.env.SESSION_SECRET = "too-short";
      await expect(signSessionToken(payload)).rejects.toThrow(/SESSION_SECRET/);
      expect(await verifySessionToken("not.even.a.jwt")).toBeNull();

      delete process.env.SESSION_SECRET;
      await expect(signSessionToken(payload)).rejects.toThrow(/SESSION_SECRET/);
      expect(await verifySessionToken("not.even.a.jwt")).toBeNull();
    } finally {
      if (original === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = original;
    }
  });

  it("rejects garbage input", async () => {
    expect(await verifySessionToken("not-a-jwt")).toBeNull();
    expect(await verifySessionToken("")).toBeNull();
  });

  it("normalizes unknown roles to PARTICIPANT", async () => {
    const token = await signSessionToken({ ...payload, role: "HACKER" as never });
    const verified = await verifySessionToken(token);
    expect(verified?.role).toBe("PARTICIPANT");
  });
});
