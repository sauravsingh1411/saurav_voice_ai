import { finishCall } from "@/lib/finish-call";
import { privateJson, requireTwilioSignature } from "@/lib/security";
import { findCallByExternalId, getCall } from "@/lib/store";

export async function POST(request: Request) {
  const verified = await requireTwilioSignature(request);
  if (verified instanceof Response) return verified;

  const url = new URL(request.url);
  const callIdParam = url.searchParams.get("callId");
  const callSid = verified.params.CallSid || "";
  const callStatus = verified.params.CallStatus || "";

  const terminal = ["completed", "busy", "failed", "no-answer", "canceled"];
  if (!terminal.includes(callStatus)) {
    return privateJson({ ok: true, ignored: true, callStatus });
  }

  const call =
    (callIdParam ? await getCall(callIdParam) : null) ||
    (callSid ? await findCallByExternalId(callSid) : null);

  if (!call || call.source !== "phone") {
    return privateJson({ ok: false, error: "Call not found" }, { status: 404 });
  }

  if (call.status === "completed" && call.summary) {
    return privateJson({ ok: true, alreadyFinished: true, callId: call.id });
  }

  const result = await finishCall(call.id);
  return privateJson({ ok: true, callId: result.call?.id, delivery: result.delivery });
}
