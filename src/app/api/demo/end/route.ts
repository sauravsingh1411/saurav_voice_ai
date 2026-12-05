import { z } from "zod";
import { finishCall } from "@/lib/finish-call";
import {
  checkRateLimit,
  privateJson,
  requireAppUser,
} from "@/lib/security";
import { getCall } from "@/lib/store";

const schema = z.object({
  callId: z.string().min(1).max(80),
});

export async function POST(request: Request) {
  const user = await requireAppUser(request);
  if (user instanceof Response) return user;

  const limit = checkRateLimit({
    key: `demo-end:${user.sub}`,
    limit: 20,
    windowMs: 60 * 60 * 1000,
  });
  if (!limit.ok) {
    return privateJson(
      { error: "Too many end-call requests. Try again later." },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSec) },
      },
    );
  }

  const json = await request.json().catch(() => ({}));
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    return privateJson({ error: "Invalid request" }, { status: 400 });
  }

  const existing = await getCall(parsed.data.callId);
  if (!existing) {
    return privateJson({ error: "Call not found" }, { status: 404 });
  }
  if (existing.source !== "demo") {
    return privateJson({ error: "Not a practice call" }, { status: 403 });
  }

  const result = await finishCall(parsed.data.callId);
  return privateJson(result);
}
