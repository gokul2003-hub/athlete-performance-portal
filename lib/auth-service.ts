/**
 * Auth orchestration: register / login / verify flows.
 *
 * Anti-enumeration rules (BUG-004/007):
 *  - register and login share ONE issueAndSend path: policy check, OTP row,
 *    response shape, message and response timing are identical for every
 *    outcome — registered or not, verified or not.
 *  - policy blocks (30s cooldown / 5-per-hour) answer 429 with an accurate
 *    message on BOTH endpoints; the cooldown state depends only on OTP rows,
 *    which are created for every mobile, so it never reveals registration.
 *  - a WhatsApp send only happens when there is a verified account to sign in
 *    to (login) or a registration payload to complete (register) — unregistered
 *    numbers are never messaged. The response still claims nothing beyond the
 *    uniform conditional message.
 *  - verify: every failure returns the same generic 401 message.
 *
 * Registration data is never written before OTP proof (BUG-006): details ride
 * on OtpCode.payload and the participant row is created/updated inside
 * verifyOtpAndSignIn, allocating its ATH-<CODE>-<seq> ID transactionally.
 */
import type { Participant } from "@prisma/client";
import { prisma } from "./prisma";
import { ApiError, ERROR_CODES } from "./errors";
import { OtpStore } from "./otp";
import { OTP_TTL_SECONDS } from "./constants";
import { withParticipantTransaction, allocateParticipantId } from "./id-generator";
import { getWhatsAppProvider } from "./whatsapp";
import { rateLimiter, enforceRateLimit, releaseRateLimit } from "./rate-limit";
import type { LoginInput, RegisterInput, VerifyInput } from "./validation";

export type SendOtpData = {
  sent: true;
  message: string;
  devOtp?: string;
  expiresInSeconds: number;
  provider: string;
};

export type SignInResult = { participant: Participant };

/** Byte-identical for every register/login outcome. */
const OTP_SENT_MESSAGE =
  "If this number is registered, an OTP has been sent to its WhatsApp. It expires in 5 minutes.";

const GENERIC_OTP_ERROR = "Invalid or expired code. Please request a new one.";

/**
 * Minimum wall-clock time for every register/login success response. Both the
 * "sent" and "nothing to send" paths wait for it, so response timing cannot be
 * used to distinguish registered from unregistered numbers (BUG-004).
 * Set AUTH_RESPONSE_FLOOR_MS to tune (0 disables).
 */
function responseFloorMs(): number {
  const raw = Number(process.env.AUTH_RESPONSE_FLOOR_MS);
  if (Number.isFinite(raw) && raw >= 0 && raw <= 30_000) return raw;
  return 1200;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isUniqueViolation(err: unknown): boolean {
  return (err as { code?: string })?.code === "P2002";
}

/** Safe error shape for server logs — never includes the OTP or secrets. */
function safeErrInfo(err: unknown): { name: string; code?: unknown; message: string } {
  if (err instanceof Error) {
    return {
      name: err.name,
      code: (err as { code?: unknown }).code,
      message: err.message,
    };
  }
  return { name: "UnknownError", message: String(err) };
}

function invalidOtpError(): ApiError {
  return new ApiError(401, ERROR_CODES.INVALID_OTP, GENERIC_OTP_ERROR);
}

type RegistrationPayload = { name: string; districtId: string; centerId: string };

function parseRegistrationPayload(raw: string | null): RegistrationPayload | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<RegistrationPayload>;
    if (
      typeof parsed.name === "string" &&
      typeof parsed.districtId === "string" &&
      typeof parsed.centerId === "string"
    ) {
      return { name: parsed.name, districtId: parsed.districtId, centerId: parsed.centerId };
    }
  } catch {
    // corrupt payload → treat as a login code
  }
  return null;
}

/**
 * Shared: policy check + issue (one transaction) + optional send + uniform
 * response timing. Throws ApiError.
 */
async function issueAndSend(
  mobile: string,
  opts: { payload: string | null; send: boolean; ipKey: string }
): Promise<SendOtpData> {
  const startedAt = Date.now();

  // Fail closed on provider misconfiguration BEFORE any write (BUG-001).
  const provider = getWhatsAppProvider();

  // Cooldown/hourly decision and the insert happen atomically so concurrent
  // requests cannot interleave between the read and the write (BUG-016).
  const { id, code } = await prisma.$transaction(async (tx) => {
    const store = new OtpStore(tx);
    const decision = await store.sendPolicy(mobile);
    if (!decision.allowed) {
      throw new ApiError(
        429,
        ERROR_CODES.RATE_LIMITED,
        decision.reason === "cooldown"
          ? `Please wait ${decision.retryAfterSeconds} seconds before requesting another code.`
          : "Hourly limit reached for this number. Please try again later.",
        { retryAfterSeconds: decision.retryAfterSeconds }
      );
    }
    return store.issue(mobile, { payload: opts.payload });
  });

  if (opts.send) {
    try {
      // The OTP is marked sent ONLY after the provider accepts it (Twilio
      // returns a message SID; providers throw on any failure).
      await provider.sendOtp({ to: mobile, code, ttlSeconds: OTP_TTL_SECONDS });
    } catch (err) {
      // (a) delete the dangling OTP so it cannot be used and
      // (b) do NOT burn rate-limit quota: roll back the just-recorded hit and
      //     remove the OTP row (per-number cooldown/hourly counts read OTP
      //     rows, so removing it fully restores the user's quota).
      await prisma.otpCode.delete({ where: { id } }).catch(() => undefined);
      await releaseRateLimit(rateLimiter, opts.ipKey);
      // eslint-disable-next-line no-console
      console.error(
        "[auth] WhatsApp provider failed:",
        safeErrInfo(err) // name + code + message only — NEVER the OTP
      );
      throw new ApiError(
        502,
        ERROR_CODES.PROVIDER_ERROR,
        "We could not send the code right now. Please try again."
      );
    }
  }

  const floor = responseFloorMs();
  const elapsed = Date.now() - startedAt;
  if (elapsed < floor) await sleep(floor - elapsed);

  // The raw code is echoed only behind the explicit dev opt-in, and only for
  // the dev provider — never for meta/twilio, never by default (BUG-001).
  const includeDevOtp = process.env.ALLOW_DEV_OTP === "1" && provider.name === "dev";

  return {
    sent: true,
    message: OTP_SENT_MESSAGE,
    expiresInSeconds: OTP_TTL_SECONDS,
    provider: provider.name,
    ...(includeDevOtp ? { devOtp: code } : {}),
  };
}

/**
 * POST /api/auth/register
 * Validates the selected district/center, then runs the shared OTP flow.
 * The participant row is NOT touched here — details travel on the OTP payload
 * and are applied only after the code is verified (BUG-006). An already
 * verified mobile behaves like login (details untouched).
 */
export async function startRegister(
  input: RegisterInput,
  clientIpAddr: string
): Promise<SendOtpData> {
  // Per-IP guard (the per-number limits below are the primary control). Released
  // again if the provider send fails (requirement: a send failure does not burn
  // the user's rate-limit quota).
  const ipKey = `otp-send-ip:${clientIpAddr}`;
  await enforceRateLimit(rateLimiter, ipKey, 20, 60_000);

  const district = await prisma.district.findUnique({ where: { id: input.districtId } });
  if (!district) {
    throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, "Please select a valid district.");
  }
  const center = await prisma.center.findUnique({ where: { id: input.centerId } });
  if (!center || center.districtId !== district.id) {
    throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, "Please select a valid assessment center.");
  }

  const existing = await prisma.participant.findUnique({ where: { mobile: input.mobile } });
  const payload = existing?.verified
    ? null
    : JSON.stringify({
        name: input.name,
        districtId: district.id,
        centerId: center.id,
      } satisfies RegistrationPayload);

  return issueAndSend(input.mobile, { payload, send: true, ipKey });
}

/** POST /api/auth/login — same flow and response as register (BUG-004). */
export async function startLogin(
  input: LoginInput,
  clientIpAddr: string
): Promise<SendOtpData> {
  const ipKey = `otp-send-ip:${clientIpAddr}`;
  await enforceRateLimit(rateLimiter, ipKey, 20, 60_000);

  const participant = await prisma.participant.findUnique({
    where: { mobile: input.mobile },
  });

  // Policy check + OTP row are identical for every mobile; only the WhatsApp
  // send is skipped when there is no verified account to sign in to, so
  // unregistered numbers are never messaged (and never burned through the
  // provider's budget).
  return issueAndSend(input.mobile, {
    payload: null,
    send: participant?.verified === true,
    ipKey,
  });
}

/**
 * POST /api/auth/verify — verifies the newest OTP, then (and only then)
 * creates or updates the participant (BUG-006) and opens the session cookie.
 */
export async function verifyOtpAndSignIn(
  input: VerifyInput,
  clientIpAddr: string
): Promise<SignInResult> {
  await enforceRateLimit(rateLimiter, `otp-verify-ip:${clientIpAddr}`, 30, 60_000);

  const store = new OtpStore(prisma);
  const { outcome, payload } = await store.verify(input.mobile, input.code);

  if (outcome !== "ok") {
    // Single generic message for wrong code / expired / consumed / max attempts.
    throw invalidOtpError();
  }

  const registration = parseRegistrationPayload(payload);

  if (registration) {
    // Ownership of the mobile is proven — NOW the participant may be written.
    const existing = await prisma.participant.findUnique({ where: { mobile: input.mobile } });
    if (existing) {
      const participant = await prisma.participant.update({
        where: { id: existing.id },
        data: {
          name: registration.name,
          districtId: registration.districtId,
          centerId: registration.centerId,
          verified: true,
        },
      });
      return { participant };
    }

    const district = await prisma.district.findUnique({ where: { id: registration.districtId } });
    if (!district) throw invalidOtpError();

    try {
      const participant = await withParticipantTransaction(async (tx) => {
        const participantId = await allocateParticipantId(tx, district.code);
        return tx.participant.create({
          data: {
            participantId,
            name: registration.name,
            mobile: input.mobile,
            districtId: registration.districtId,
            centerId: registration.centerId,
            verified: true,
          },
        });
      });
      return { participant };
    } catch (err) {
      if (isUniqueViolation(err)) {
        // Concurrent verify of the same mobile — reuse the winner's row.
        const raced = await prisma.participant.findUnique({ where: { mobile: input.mobile } });
        if (raced) return { participant: raced };
      }
      throw err;
    }
  }

  // Login flow: the account must already exist (a valid code for an
  // unregistered number still fails with the same generic message).
  let participant = await prisma.participant.findUnique({
    where: { mobile: input.mobile },
  });
  if (!participant) throw invalidOtpError();

  if (!participant.verified) {
    // OTP proof completes a pending (e.g. seeded, never-verified) registration.
    participant = await prisma.participant.update({
      where: { id: participant.id },
      data: { verified: true },
    });
  }

  return { participant };
}
