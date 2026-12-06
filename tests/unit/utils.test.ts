import { describe, expect, it } from "vitest";
import { formatMobile, isSafeNextPath, maskMobile } from "@/lib/utils";

describe("formatMobile", () => {
  it("formats Indian E.164 numbers without mis-splitting the country code", () => {
    // Regression: a greedy `(\d{1,3})` match produced "+918 020454553".
    expect(formatMobile("+919876543210")).toBe("+91 9876543210");
    expect(formatMobile("+918020454553")).toBe("+91 8020454553");
    expect(formatMobile("+916380012345")).toBe("+91 6380012345");
  });

  it("formats other country codes", () => {
    expect(formatMobile("+14155552671")).toBe("+1 4155552671");
    expect(formatMobile("+442071838750")).toBe("+44 2071838750");
  });

  it("returns the input unchanged when it is not E.164", () => {
    expect(formatMobile("9876543210")).toBe("9876543210");
    expect(formatMobile("")).toBe("");
  });
});

describe("maskMobile", () => {
  it("masks Indian numbers as +91 98****1234", () => {
    expect(maskMobile("+919876543210")).toBe("+91 98****3210");
    expect(maskMobile("+918020454553")).toBe("+91 80****4553");
  });

  it("masks non-Indian numbers by head/tail", () => {
    expect(maskMobile("+14155552671")).toBe("+14****2671");
  });

  it("degrades safely for short values", () => {
    expect(maskMobile("+12")).toBe("****");
  });
});

describe("isSafeNextPath (open-redirect guard)", () => {
  it("accepts plain internal paths", () => {
    expect(isSafeNextPath("/districts")).toBe(true);
    expect(isSafeNextPath("/centers/abc?sort=score")).toBe(true);
    expect(isSafeNextPath("/participants/ATH-CHN-00001")).toBe(true);
    expect(isSafeNextPath("/login?next=/districts")).toBe(true);
  });

  it("rejects absolute and protocol-relative URLs", () => {
    expect(isSafeNextPath("https://evil.com")).toBe(false);
    expect(isSafeNextPath("//evil.com")).toBe(false);
    expect(isSafeNextPath("///evil.com")).toBe(false);
    expect(isSafeNextPath("javascript:alert(1)")).toBe(false);
  });

  it("rejects backslash payloads browsers normalise to //host", () => {
    // Browsers treat \ as / in URLs: new URL("/\\evil.com", origin) leaves origin.
    expect(isSafeNextPath("/\\evil.com")).toBe(false);
    expect(isSafeNextPath("/\\/evil.com")).toBe(false);
    expect(isSafeNextPath("/\\t/evil.com")).toBe(false);
  });

  it("rejects control characters stripped by URL parsers", () => {
    const slash = String.fromCharCode(47);
    const tab = String.fromCharCode(9);
    const nl = String.fromCharCode(10);
    const nul = String.fromCharCode(0);
    expect(isSafeNextPath(slash + tab + slash + "evil.com")).toBe(false);
    expect(isSafeNextPath(slash + nl + slash + "evil.com")).toBe(false);
    expect(isSafeNextPath(slash + nul)).toBe(false);
  });

  it("rejects empty, relative and oversized values", () => {
    expect(isSafeNextPath("")).toBe(false);
    expect(isSafeNextPath("districts")).toBe(false);
    expect(isSafeNextPath(undefined)).toBe(false);
    expect(isSafeNextPath(null)).toBe(false);
    expect(isSafeNextPath(`/${"a".repeat(300)}`)).toBe(false);
  });
});
