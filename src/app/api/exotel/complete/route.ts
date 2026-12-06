import { finishCall } from "@/lib/finish-call";
import {
  assertExotelWebhook,
  exotelParams,
  hasExotel,
} from "@/lib/exotel";
import {
  appendTranscript,
  findCallByExternalId,
  updateCall,
} from "@/lib/store";

/**
 * Exotel Passthru after Record/Voicemail — ends the call in Krid
 * and sends the short WhatsApp brief.
 */
async function handle(request: Request) {
  if (!hasExotel()) {
    return new Response("Exotel not configured", { status: 503 });
  }
  const gate = assertExotelWebhook(request);
  if (!gate.ok) {
    return new Response(gate.error, { status: 401 });
  }

  const form =
    request.method === "POST"
      ? await request.formData().catch(() => undefined)
      : undefined;
  const params = exotelParams(request, form);

  if (!params.callSid) {
    return new Response("missing CallSid", { status: 400 });
  }

  const call = await findCallByExternalId(params.callSid);
  if (!call) {
    return new Response("call not found", { status: 404 });
  }

  if (params.digits) {
    await appendTranscript(call.id, "caller", `Keypad: ${params.digits}`);
  }
  if (params.recordingUrl) {
    await appendTranscript(
      call.id,
      "caller",
      `Left a voice message: ${params.recordingUrl}`,
    );
  } else if (
    call.transcript.filter((m) => m.role === "caller").length === 0
  ) {
    await appendTranscript(
      call.id,
      "caller",
      "Caller reached Krid (no speech transcript captured on this Exotel flow).",
    );
  }

  if (params.status === "no-answer" || params.status === "failed") {
    await updateCall(call.id, { status: "failed" });
  }

  await finishCall(call.id);

  return new Response("ok", {
    status: 200,
    headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
  });
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
