import { handleApi } from "@/lib/errors";
import { assertSameOrigin, clientIp } from "@/lib/csrf";
import { parseBody, registerSchema } from "@/lib/validation";
import { startRegister } from "@/lib/auth-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleApi(async () => {
    assertSameOrigin(request);
    const ip = clientIp(request);
    const input = await parseBody(request, registerSchema);
    return startRegister(input, ip);
  });
}
