/**
 * Server-only auth helpers: session cookie (httpOnly, SameSite=Lax, Secure in prod).
 *
 * getSession() verifies the JWT signature AND checks the `sv` claim against
 * Participant.sessionVersion — bumping the row (logout) revokes every
 * outstanding cookie for that athlete (BUG-018).
 */
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "./constants";
import { prisma } from "./prisma";
import {
  signSessionToken,
  verifySessionToken,
  type SessionPayload,
} from "./session-token";

const COOKIE_OPTS = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
};

export async function createSession(payload: SessionPayload): Promise<void> {
  const token = await signSessionToken(payload);
  cookies().set(SESSION_COOKIE, token, {
    ...COOKIE_OPTS,
    maxAge: 7 * 24 * 60 * 60,
  });
}

export async function getSession(): Promise<SessionPayload | null> {
  const token = cookies().get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await verifySessionToken(token);
  if (!session) return null;
  // Revocation check: the token must match the participant's current version.
  const participant = await prisma.participant.findUnique({
    where: { id: session.sub },
    select: { sessionVersion: true },
  });
  if (!participant || participant.sessionVersion !== session.sv) return null;
  return session;
}

/** Invalidate every outstanding session cookie for a participant. */
export async function revokeParticipantSessions(participantId: string): Promise<void> {
  await prisma.participant
    .update({
      where: { id: participantId },
      data: { sessionVersion: { increment: 1 } },
    })
    .catch(() => undefined); // participant gone — nothing to revoke
}

export async function destroySession(): Promise<void> {
  cookies().set(SESSION_COOKIE, "", { ...COOKIE_OPTS, maxAge: 0 });
}

/** Server components: returns session or null (does not redirect). */
export async function requireSession(): Promise<SessionPayload | null> {
  return getSession();
}
