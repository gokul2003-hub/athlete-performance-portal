/**
 * WhatsApp address + E.164 normalization for Twilio.
 *
 * - Mobile numbers are normalized to E.164 (`+91XXXXXXXXXX`; a bare 10-digit
 *   number is treated as an Indian number and gets `+91`).
 * - The `whatsapp:` scheme is added EXACTLY ONCE — an input that already
 *   carries `whatsapp:` is not double-prefixed (`whatsapp:whatsapp:…`).
 */

const SCHEME = "whatsapp:";

/** Strip any existing `whatsapp:` scheme (case-insensitive, repeat-safe). */
function stripScheme(raw: string): string {
  let s = String(raw).trim();
  while (s.toLowerCase().startsWith(SCHEME)) s = s.slice(SCHEME.length).trim();
  return s;
}

/** Normalize a phone number to E.164 WITHOUT any scheme. Throws on garbage. */
export function normalizeE164(raw: string): string {
  const s = stripScheme(raw).replace(/[\s()-]/g, "");
  if (/^\+\d{8,15}$/.test(s)) return s;
  if (/^\d{10}$/.test(s)) return `+91${s}`; // app convention: bare 10-digit = India
  if (/^\d{11,15}$/.test(s)) return `+${s}`; // e.g. 919876543210 → +919876543210
  throw new Error("Invalid phone number: cannot normalize to E.164 (+91XXXXXXXXXX)");
}

/** Full Twilio WhatsApp address: `whatsapp:+<e164>` with the scheme exactly once. */
export function toWhatsAppAddress(raw: string): string {
  return `${SCHEME}${normalizeE164(raw)}`;
}
