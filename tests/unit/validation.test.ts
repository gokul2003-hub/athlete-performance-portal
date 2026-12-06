import { describe, expect, it } from "vitest";
import { loginSchema, registerSchema, verifySchema } from "@/lib/validation";

describe("registerSchema", () => {
  const valid = {
    name: "Aarav Krishnan",
    mobile: "9876543210",
    districtId: "clx1",
    centerId: "clx2",
  };

  it("accepts a bare 10-digit Indian mobile and normalizes to E.164", () => {
    const parsed = registerSchema.parse(valid);
    expect(parsed.mobile).toBe("+919876543210");
  });

  it("accepts an already-E.164 mobile and strips formatting", () => {
    const parsed = registerSchema.parse({ ...valid, mobile: "+91 98765 43210" });
    expect(parsed.mobile).toBe("+919876543210");
  });

  it("accepts other country codes in E.164 form", () => {
    expect(registerSchema.parse({ ...valid, mobile: "+14155552671" }).mobile).toBe(
      "+14155552671"
    );
  });

  it("rejects short / long / non-numeric mobiles", () => {
    for (const bad of ["12345", "9876543210123456", "abcdefghij", ""]) {
      const r = registerSchema.safeParse({ ...valid, mobile: bad });
      expect(r.success).toBe(false);
    }
  });

  it("rejects names with digits or symbols", () => {
    expect(registerSchema.safeParse({ ...valid, name: "R0bot 42" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...valid, name: "A" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...valid, name: "" }).success).toBe(false);
  });

  it("accepts common Indian name formats", () => {
    for (const name of ["Meenakshi Sundaram", "A. R. Rahman", "Priya Lakshmanan", "Vikram Chandran", "Nithya O'Brien"]) {
      expect(registerSchema.safeParse({ ...valid, name }).success).toBe(true);
    }
  });

  it("accepts Unicode names (Tamil script and Latin diacritics)", () => {
    for (const name of ["முருகன் குமார்", "கௌசல்யா தேவி", "José Fernandes", "Zoë Mary"]) {
      expect(registerSchema.safeParse({ ...valid, name }).success).toBe(true);
    }
  });

  it("requires district and center ids", () => {
    expect(registerSchema.safeParse({ ...valid, districtId: "" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...valid, centerId: "" }).success).toBe(false);
  });
});

describe("loginSchema", () => {
  it("normalizes mobile to E.164", () => {
    expect(loginSchema.parse({ mobile: "9000000001" }).mobile).toBe("+919000000001");
  });

  it("rejects invalid mobiles", () => {
    expect(loginSchema.safeParse({ mobile: "123" }).success).toBe(false);
  });
});

describe("verifySchema", () => {
  it("accepts a 6-digit code", () => {
    expect(verifySchema.parse({ mobile: "9876543210", code: "123456" }).code).toBe("123456");
  });

  it("rejects wrong-length or non-numeric codes", () => {
    for (const code of ["12345", "1234567", "abcdef", ""]) {
      expect(verifySchema.safeParse({ mobile: "9876543210", code }).success).toBe(false);
    }
  });

  it("rejects open redirects in next", () => {
    expect(
      verifySchema.safeParse({ mobile: "9876543210", code: "123456", next: "https://evil.com" })
        .success
    ).toBe(false);
    expect(
      verifySchema.safeParse({ mobile: "9876543210", code: "123456", next: "//evil.com" }).success
    ).toBe(false);
    expect(
      verifySchema.safeParse({ mobile: "9876543210", code: "123456", next: "/centers/abc" }).success
    ).toBe(true);
  });

  it("rejects backslash and control-character redirects (browser URL normalisation)", () => {
    // new URL("/\\evil.com", origin) → https://evil.com/ in browsers.
    expect(
      verifySchema.safeParse({ mobile: "9876543210", code: "123456", next: "/\\evil.com" })
        .success
    ).toBe(false);
    const tabPath = "/" + String.fromCharCode(9) + "/evil.com";
    expect(
      verifySchema.safeParse({ mobile: "9876543210", code: "123456", next: tabPath }).success
    ).toBe(false);
    expect(
      verifySchema.safeParse({ mobile: "9876543210", code: "123456", next: "" }).success
    ).toBe(true);
  });
});
