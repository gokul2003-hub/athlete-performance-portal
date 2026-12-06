import { describe, expect, it } from "vitest";
import { ApiError, ERROR_CODES, fail, ok } from "@/lib/errors";
import { assertSameOrigin, clientIp } from "@/lib/csrf";

describe("API envelope", () => {
  it("wraps success payloads", async () => {
    const res = ok({ hello: "world" }, 201);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toEqual({ ok: true, data: { hello: "world" } });
  });

  it("wraps failures with a code and message", async () => {
    const res = fail(429, ERROR_CODES.RATE_LIMITED, "Slow down", { retryAfterSeconds: 30 });
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("RATE_LIMITED");
    expect(body.error.message).toBe("Slow down");
    expect(body.error.details).toEqual({ retryAfterSeconds: 30 });
  });

  it("ApiError carries status/code", () => {
    const err = new ApiError(401, ERROR_CODES.INVALID_OTP, "nope");
    expect(err.status).toBe(401);
    expect(err.code).toBe("INVALID_OTP");
    expect(err).toBeInstanceOf(Error);
  });
});

describe("assertSameOrigin (CSRF)", () => {
  const url = "http://localhost:3000/api/auth/login";

  it("allows same-origin requests", () => {
    const req = new Request(url, {
      method: "POST",
      headers: { origin: "http://localhost:3000" },
    });
    expect(() => assertSameOrigin(req)).not.toThrow();
  });

  it("blocks cross-origin requests", () => {
    const req = new Request(url, {
      method: "POST",
      headers: { origin: "https://evil.example.com" },
    });
    expect(() => assertSameOrigin(req)).toThrow(ApiError);
    try {
      assertSameOrigin(req);
    } catch (e) {
      expect((e as ApiError).status).toBe(403);
    }
  });

  it("blocks when only a cross-origin Referer is present", () => {
    const req = new Request(url, {
      method: "POST",
      headers: { referer: "https://evil.example.com/attack.html" },
    });
    expect(() => assertSameOrigin(req)).toThrow(/Cross-origin/);
  });

  it("allows requests without Origin/Referer (non-browser clients)", () => {
    const req = new Request(url, { method: "POST" });
    expect(() => assertSameOrigin(req)).not.toThrow();
  });

  it("rejects malformed Origin values", () => {
    const req = new Request(url, { method: "POST", headers: { origin: "not a url" } });
    expect(() => assertSameOrigin(req)).toThrow(/Invalid request origin/);
  });
});

describe("clientIp (TRUST_PROXY)", () => {
  const withHeaders = (headers: Record<string, string>) =>
    new Request("http://localhost/", { headers });

  it("ignores forwarded headers unless TRUST_PROXY=1 — shared 'unknown' bucket", () => {
    const original = process.env.TRUST_PROXY;
    try {
      delete process.env.TRUST_PROXY;
      expect(
        clientIp(withHeaders({ "x-forwarded-for": "1.2.3.4, 5.6.7.8", "x-real-ip": "9.9.9.9" }))
      ).toBe("unknown");
    } finally {
      if (original === undefined) delete process.env.TRUST_PROXY;
      else process.env.TRUST_PROXY = original;
    }
  });

  it("uses the LAST X-Forwarded-For hop when the proxy is trusted", () => {
    const original = process.env.TRUST_PROXY;
    try {
      process.env.TRUST_PROXY = "1";
      // Earlier hops are client-supplied; only the last is appended by our proxy.
      expect(clientIp(withHeaders({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" }))).toBe("5.6.7.8");
      expect(clientIp(withHeaders({ "x-real-ip": "9.9.9.9" }))).toBe("9.9.9.9");
    } finally {
      if (original === undefined) delete process.env.TRUST_PROXY;
      else process.env.TRUST_PROXY = original;
    }
  });

  it("falls back to unknown", () => {
    expect(clientIp(withHeaders({}))).toBe("unknown");
  });
});
