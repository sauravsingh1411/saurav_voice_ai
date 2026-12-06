import { checkRateLimit } from "@/lib/security";
import {
  assertExotelWebhook,
  exotelParams,
  hasExotel,
} from "@/lib/exotel";
import { createCall, findCallByExternalId, getPersona } from "@/lib/store";

/**
 * Exotel Passthru (sync) — first applet on inbound.
 * Creates a real phone CallRecord so the dashboard counts it.
 * Return 200 so the flow continues to Play → Record → Complete.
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
    // 302 → optional "busy" path in Exotel flow if configured
    return new Response("capacity", { status: 302 });
  }

  const persona = await getPersona();
  if (!persona.agentEnabled) {
    return new Response("agent-off", { status: 302 });
  }

  if (params.callSid) {
    const existing = await findCallByExternalId(params.callSid);
    if (!existing) {
      await createCall({
        source: "phone",
        from: params.from,
        to: params.to || persona.twinPhone || "exotel",
        openingLine: persona.greeting,
        externalId: params.callSid,
      });
    }
  } else {
    await createCall({
      source: "phone",
      from: params.from,
      to: params.to || persona.twinPhone || "exotel",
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
