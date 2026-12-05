import { NextResponse } from "next/server";
import { finishCall } from "@/lib/finish-call";
import { findCallByExternalId, getCall } from "@/lib/store";

export async function POST(request: Request) {
  const url = new URL(request.url);
  const callIdParam = url.searchParams.get("callId");
  const form = await request.formData();
  const callSid = String(form.get("CallSid") || "");
  const callStatus = String(form.get("CallStatus") || "");

  const terminal = ["completed", "busy", "failed", "no-answer", "canceled"];
  if (!terminal.includes(callStatus)) {
    return NextResponse.json({ ok: true, ignored: true, callStatus });
  }

  const call =
    (callIdParam ? await getCall(callIdParam) : null) ||
    (callSid ? await findCallByExternalId(callSid) : null);

  if (!call) {
    return NextResponse.json({ ok: false, error: "Call not found" }, { status: 404 });
  }

  if (call.status === "completed" && call.summary) {
    return NextResponse.json({ ok: true, alreadyFinished: true, callId: call.id });
  }

  const result = await finishCall(call.id);
  return NextResponse.json({ ok: true, ...result });
}
