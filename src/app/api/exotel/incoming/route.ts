import { checkRateLimit } from "@/lib/security";
import {
  assertExotelWebhook,
  exotelParams,
  hasExotel,
} from "@/lib/exotel";
import {
  createCall,
  findCallByExternalId,
  getPersona,
  updateCall,
} from "@/lib/store";

/**
 * Exotel Passthru (sync) — first applet on inbound.
 * Creates a real phone CallRecord so the dashboard counts it.
 * Return 200 → Greeting; non-200 → Exotel Hangup path (stored as missed).
 */
async function storeMissed(input: {
  from: string;
  to: string;
  callSid?: string;
  reason: string;
}) {
  if (input.callSid) {
    const existing = await findCallByExternalId(input.callSid);
    if (existing) {
      await updateCall(existing.id, {
        status: "failed",
        endedAt: new Date().toISOString(),
        summary: {
          headline: "Missed call",
          overview: input.reason,
          keyPoints: [input.reason],
          actionNeeded: false,
          suggestedReply: "",
          urgency: "low",
        },
        whatsappStatus: "skipped",
      });
      return;
    }
  }
  const call = await createCall({
    source: "phone",
    from: input.from,
    to: input.to,
    status: "failed",
    externalId: input.callSid,
  });
  await updateCall(call.id, {
    endedAt: new Date().toISOString(),
    summary: {
      headline: "Missed call",
      overview: input.reason,
      keyPoints: [input.reason],
      actionNeeded: false,
      suggestedReply: "",
      urgency: "low",
    },
    whatsappStatus: "skipped",
  });
}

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
  const persona = await getPersona();
  const to = params.to || persona.twinPhone || "exotel";

  const globalLimit = checkRateLimit({
    key: "phone-openai:global",
    limit: 40,
    windowMs: 60 * 60 * 1000,
  });
  const callerLimit = checkRateLimit({
    key: `phone-openai:from:${params.from}`,
    limit: 8,
    windowMs: 60 * 60 * 1000,
  });
  if (!globalLimit.ok || !callerLimit.ok) {
    await storeMissed({
      from: params.from,
      to,
      callSid: params.callSid || undefined,
      reason: "Agent was at capacity — call not answered.",
    }).catch(() => undefined);
    return new Response("capacity", { status: 302 });
  }

  if (!persona.agentEnabled) {
    await storeMissed({
      from: params.from,
      to,
      callSid: params.callSid || undefined,
      reason: "Agent was Off — call not answered.",
    }).catch(() => undefined);
    return new Response("agent-off", { status: 302 });
  }

  if (params.callSid) {
    const existing = await findCallByExternalId(params.callSid);
    if (!existing) {
      await createCall({
        source: "phone",
        from: params.from,
        to,
        openingLine: persona.greeting,
        externalId: params.callSid,
      });
    }
  } else {
    await createCall({
      source: "phone",
      from: params.from,
      to,
      openingLine: persona.greeting,
    });
  }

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
