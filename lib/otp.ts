/**
 * OTP policy + storage.
 *
 * Pure functions (unit-tested):
 *  - generateOtpCode / hashOtp / evaluateOtp (constant-time, expiry, attempts, single-use)
 *  - evaluateSend (30s resend cooldown, max 5 sends/hour)
 *
 * Storage is Prisma-backed with a thin wrapper so provider + route logic stays thin.
 */
import { createHash, randomInt, randomBytes, timingSafeEqual } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import {
  OTP_MAX_ATTEMPTS,
  OTP_MAX_SENDS_PER_HOUR,
  OTP_RESEND_COOLDOWN_SECONDS,
  OTP_TTL_SECONDS,
} from "./constants";

type Db = PrismaClient | Prisma.TransactionClient;

/* ------------------------------ pure policy ------------------------------ */

export function generateOtpCode(length = 6): string {
  let out = "";
  for (let i = 0; i < length; i++) out += randomInt(0, 10).toString();
  return out;
}

export function hashOtp(code: string, salt: string): string {
  return createHash("sha256").update(`${salt}:${code}`).digest("hex");
}

export function newSalt(): string {
  return randomBytes(16).toString("hex");
}

function constantTimeEquals(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex, "hex");
  const b = Buffer.from(bHex, "hex");
  if (a.length !== b.length || a.length === 0) {
    // Still burn a comparison to reduce timing signal.
    timingSafeEqual(Buffer.alloc(1), Buffer.alloc(1));
    return false;
  }
  return timingSafeEqual(a, b);
}

export type OtpRecord = {
  codeHash: string;
  salt: string;
  expiresAt: Date;
  attempts: number;
  consumedAt: Date | null;
};

export type OtpVerifyOutcome = "ok" | "failed" | "max_attempts";

/**
 * Evaluate a code against a stored OTP record.
 * - single-use (consumedAt set => failed)
 * - 5-minute expiry
 * - max attempts (caller consumes the record when max_attempts is returned)
 * - constant-time compare
 * NOTE: all failure reasons map to the same generic user-facing message.
 */
export function evaluateOtp(
  record: OtpRecord,
  code: string,
  now: Date = new Date(),
  maxAttempts = OTP_MAX_ATTEMPTS
): OtpVerifyOutcome {
  if (record.consumedAt) return "failed";
  if (now.getTime() >= record.expiresAt.getTime()) return "failed";
  if (record.attempts >= maxAttempts) return "max_attempts";
  const expected = hashOtp(code, record.salt);
  if (!constantTimeEquals(record.codeHash, expected)) return "failed";
  return "ok";
}

export type SendDecision =
  | { allowed: true }
  | { allowed: false; reason: "cooldown" | "hourly_limit"; retryAfterSeconds: number };

/**
 * Resend policy:
 *  - 30s cooldown measured from the newest send, EXCEPT once that OTP has been
 *    successfully consumed (verification) — then a fresh send is allowed so the
 *    register -> verify -> logout -> login flow works immediately.
 *  - max OTP_TTL sends per hour per number (counted over all rows created in
 *    the window, including consumed ones, so it cannot be bypassed).
 */
export function evaluateSend(input: {
  now: Date;
  newestOtp: { createdAt: Date; consumedAt: Date | null } | null;
  sendsInLastHour: number;
  cooldownSeconds?: number;
  maxSendsPerHour?: number;
}): SendDecision {
  const cooldownSeconds = input.cooldownSeconds ?? OTP_RESEND_COOLDOWN_SECONDS;
  const maxSendsPerHour = input.maxSendsPerHour ?? OTP_MAX_SENDS_PER_HOUR;

  if (input.sendsInLastHour >= maxSendsPerHour) {
    return {
      allowed: false,
      reason: "hourly_limit",
      retryAfterSeconds: 60 * 60,
    };
  }
  const newest = input.newestOtp;
  if (newest && !newest.consumedAt) {
    const elapsed = (input.now.getTime() - newest.createdAt.getTime()) / 1000;
    if (elapsed < cooldownSeconds) {
      return {
        allowed: false,
        reason: "cooldown",
        retryAfterSeconds: Math.ceil(cooldownSeconds - elapsed),
      };
    }
  }
  return { allowed: true };
}

/* --------------------------- Prisma-backed store -------------------------- */

export type IssuedOtp = {
  code: string; // only ever populated in dev mode responses
  expiresInSeconds: number;
  devOtp?: string;
};

export class OtpStore {
  constructor(private db: Db) {}

  /** Read-only checks used by evaluateSend. */
  async sendPolicy(mobile: string, now: Date = new Date()): Promise<SendDecision> {
    const [newestOtp, sendsInLastHour] = await Promise.all([
      this.db.otpCode.findFirst({
        where: { mobile },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true, consumedAt: true },
      }),
      this.db.otpCode.count({
        where: { mobile, createdAt: { gte: new Date(now.getTime() - 60 * 60 * 1000) } },
      }),
    ]);
    return evaluateSend({ now, newestOtp, sendsInLastHour });
  }

  /** Create a new OTP row (older rows are kept for hourly accounting but are
   *  superseded — only the newest unconsumed row is ever accepted).
   *  `payload` carries pending registration details (JSON) that are applied
   *  only after this OTP is proven — no participant writes before then. */
  async issue(
    mobile: string,
    opts: { now?: Date; payload?: string | null } = {}
  ): Promise<{ id: string; code: string }> {
    const now = opts.now ?? new Date();
    const code = generateOtpCode();
    const salt = newSalt();
    const row = await this.db.otpCode.create({
      data: {
        mobile,
        codeHash: hashOtp(code, salt),
        salt,
        expiresAt: new Date(now.getTime() + OTP_TTL_SECONDS * 1000),
        ...(opts.payload ? { payload: opts.payload } : {}),
      },
    });
    return { id: row.id, code };
  }

  /**
   * Verify + consume atomically. Returns:
   *  - outcome      : ok / failed / max_attempts
   *  - payload      : registration payload carried by the consumed OTP (null
   *                   for login-issued codes); only meaningful when ok.
   *  - ok           : code valid, OTP consumed (single-use guaranteed via updateMany count)
   *  - failed       : wrong code / expired / already used (attempts incremented)
   *  - max_attempts : attempt budget exhausted (record consumed; caller should send a new code)
   */
  async verify(
    mobile: string,
    code: string,
    now: Date = new Date()
  ): Promise<{ outcome: "ok" | "failed" | "max_attempts"; payload: string | null }> {
    const record = await this.db.otpCode.findFirst({
      where: { mobile, consumedAt: null },
      orderBy: { createdAt: "desc" },
    });
    if (!record) return { outcome: "failed", payload: null };

    const outcome = evaluateOtp(record, code, now);
    if (outcome === "ok") {
      // Single-use: only consume if still unconsumed (guards parallel verifies).
      const consumed = await this.db.otpCode.updateMany({
        where: { id: record.id, consumedAt: null },
        data: { consumedAt: now },
      });
      return consumed.count === 1
        ? { outcome: "ok", payload: record.payload ?? null }
        : { outcome: "failed", payload: null };
    }
    if (outcome === "max_attempts") {
      await this.db.otpCode.updateMany({
        where: { id: record.id, consumedAt: null },
        data: { consumedAt: now },
      });
      return { outcome: "max_attempts", payload: null };
    }
    // Wrong code: increment attempts; consume when budget is exhausted.
    const updated = await this.db.otpCode.updateMany({
      where: { id: record.id, consumedAt: null },
      data: { attempts: { increment: 1 } },
    });
    if (updated.count === 0) return { outcome: "failed", payload: null }; // consumed concurrently
    const attempts = record.attempts + 1;
    if (attempts >= OTP_MAX_ATTEMPTS) {
      await this.db.otpCode.updateMany({
        where: { id: record.id, consumedAt: null },
        data: { consumedAt: now },
      });
      return { outcome: "max_attempts", payload: null };
    }
    return { outcome: "failed", payload: null };
  }
}

export type { Prisma };
