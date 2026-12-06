/**
 * Edge-safe session token utilities (jose only — no Prisma, no next/headers).
 * Used by middleware.ts; cookie helpers live in lib/auth.ts.
 *
 * Security:
 *  - No hardcoded secret fallback: SESSION_SECRET must be set (>= 32 chars) or
 *    signing throws and verification fails closed (returns null).
 *  - Every token carries a `sv` (sessionVersion) claim; lib/auth.ts compares it
 *    to Participant.sessionVersion so logout can revoke all outstanding tokens.
 */
import { jwtVerify, SignJWT } from "jose";
import { SESSION_TTL_DAYS } from "./constants";
import type { Role } from "./constants";

export type SessionPayload = {
  sub: string; // participant.id
  pid: string; // participantId ATH-CHN-00012
  role: Role;
  mobile: string;
  name: string;
  sv: number; // Participant.sessionVersion at issue time
};

const MIN_SECRET_LENGTH = 32;

/**
 * Resolve the signing secret. Throws when missing/too short so a deployment
 * can never silently fall back to a known literal (BUG-002).
 */
function getSecret(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `SESSION_SECRET must be set to a random value of at least ${MIN_SECRET_LENGTH} characters ` +
        '(generate one with: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'base64url\'))").'
    );
  }
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({
    pid: payload.pid,
    role: payload.role,
    mobile: payload.mobile,
    name: payload.name,
    sv: payload.sv,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setIssuer("athlete-portal")
    .setExpirationTime(`${SESSION_TTL_DAYS}d`)
    .sign(getSecret());
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret(), { issuer: "athlete-portal" });
    if (!payload.sub || typeof payload.pid !== "string" || typeof payload.role !== "string") {
      return null;
    }
    return {
      sub: payload.sub,
      pid: payload.pid,
      role: payload.role === "ADMIN" ? "ADMIN" : "PARTICIPANT",
      mobile: typeof payload.mobile === "string" ? payload.mobile : "",
      name: typeof payload.name === "string" ? payload.name : "",
      // Tokens minted before the sv claim existed fail the DB comparison in
      // lib/auth.ts (DB default 0 vs missing claim handled as 0 → then match;
      // we normalise to 0 here so behaviour is explicit).
      sv: typeof payload.sv === "number" && Number.isInteger(payload.sv) ? payload.sv : 0,
    };
  } catch {
    // Includes a missing/invalid SESSION_SECRET — fail closed.
    return null;
  }
}
