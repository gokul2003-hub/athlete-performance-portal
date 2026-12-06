import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Validate an internal redirect target (`?next=...`).
 *
 * Rejects anything that could leave the origin (BUG-005):
 *  - not starting with a single `/` (absolute URLs, `//host`, protocol-relative)
 *  - backslashes — browsers normalise `\` to `/` in URLs, so `/\evil.com`
 *    becomes the protocol-relative `//evil.com`
 *  - control characters (stripped by URL parsers: `/\t/evil.com` → `//evil.com`)
 *  - anything whose parsed origin differs from a same-origin base
 */
export function isSafeNextPath(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const v = value.trim();
  if (v.length === 0 || v.length > 200) return false;
  if (!v.startsWith("/") || v.startsWith("//")) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\\\u0000-\u001f\u007f]/.test(v)) return false;
  try {
    const base = "https://same-origin.invalid";
    return new URL(v, base).origin === base;
  } catch {
    return false;
  }
}

/**
 * Mask a mobile number for display: +919876543210 -> "+91 98****1234".
 * Only admins (or the owner, handled by callers) see the full number.
 */
export function maskMobile(e164: string): string {
  const digits = e164.replace(/^\+/, "");
  if (digits.length < 6) return "****";
  const country = digits.startsWith("91") && digits.length === 12 ? "91" : "";
  const national = country ? digits.slice(2) : digits;
  if (national.length < 6) return `+${digits.slice(0, 3)}****`;
  const head = national.slice(0, 2);
  const tail = national.slice(-4);
  const cc = country ? `+${country} ` : "+";
  return `${cc}${head}****${tail}`;
}

/**
 * Display form of an E.164 number: +919876543210 -> "+91 9876543210".
 *
 * A naive greedy `(\d{1,3})` country-code match mis-splits Indian numbers
 * (+91 + 10 digits = 12 digits) as "918", so we pick the split that leaves a
 * plausible 10+ digit national number, preferring the longer country code.
 */
export function formatMobile(e164: string): string {
  const m = /^\+(\d{1,3})(\d{4,14})$/.exec(e164);
  if (!m || !m[1] || !m[2]) return e164;
  const all = m[1] + m[2];
  for (const ccLen of [3, 2, 1] as const) {
    if (all.length - ccLen >= 10) return `+${all.slice(0, ccLen)} ${all.slice(ccLen)}`;
  }
  return `+${m[1]} ${m[2]}`;
}

export function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatDateTime(date: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
