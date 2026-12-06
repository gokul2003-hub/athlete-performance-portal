import { handleApi } from "@/lib/errors";
import { assertSameOrigin, clientIp } from "@/lib/csrf";
import { parseBody, verifySchema } from "@/lib/validation";
import { verifyOtpAndSignIn } from "@/lib/auth-service";
import { createSession } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleApi(async () => {
    assertSameOrigin(request);
    const ip = clientIp(request);
    const input = await parseBody(request, verifySchema);
    const { participant } = await verifyOtpAndSignIn(input, ip);

    await createSession({
      sub: participant.id,
      pid: participant.participantId,
      role: participant.role === "ADMIN" ? "ADMIN" : "PARTICIPANT",
      mobile: participant.mobile,
      name: participant.name,
      sv: participant.sessionVersion,
    });

    return {
      redirect: input.next && input.next.length > 0 ? input.next : "/districts",
      participant: {
        id: participant.id,
        participantId: participant.participantId,
        name: participant.name,
        role: participant.role,
      },
    };
  });
}
