import { handleApi } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/csrf";
import { destroySession, getSession, revokeParticipantSessions } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleApi(async () => {
    assertSameOrigin(request);
    // Bump sessionVersion so every outstanding cookie for this athlete
    // (including one copied off this device) is rejected from now on.
    const session = await getSession();
    if (session) await revokeParticipantSessions(session.sub);
    await destroySession();
    return { loggedOut: true };
  });
}
