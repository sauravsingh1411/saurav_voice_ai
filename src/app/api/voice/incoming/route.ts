import twilio from "twilio";
import { publicBaseUrl } from "@/lib/config";
import { checkRateLimit, requireTwilioSignature } from "@/lib/security";
import { createCall, getPersona } from "@/lib/store";
import { speakOnCall } from "@/lib/twilio-speak";

export async function POST(request: Request) {
  const verified = await requireTwilioSignature(request);
  if (verified instanceof Response) return verified;

  const from = verified.params.From || "unknown";
  const to = verified.params.To || "twin";
  const callSid = verified.params.CallSid || "";

  const VoiceResponse = twilio.twiml.VoiceResponse;
  const twiml = new VoiceResponse();
  const persona = await getPersona();

  const globalLimit = checkRateLimit({
    key: "phone-openai:global",
    limit: 40,
    windowMs: 60 * 60 * 1000,
  });
  const callerLimit = checkRateLimit({
    key: `phone-openai:from:${from}`,
    limit: 8,
    windowMs: 60 * 60 * 1000,
  });

  if (!globalLimit.ok || !callerLimit.ok) {
    await speakOnCall({
      twiml,
      text: `Hey, you've reached ${persona.displayName}'s AI assistant. We're at capacity right now — please try again later or WhatsApp.`,
      voice: persona.openaiTtsVoice,
      requestUrl: request.url,
    });
    twiml.hangup();
    return new Response(twiml.toString(), {
      headers: { "Content-Type": "text/xml", "Cache-Control": "no-store" },
    });
  }

  if (!persona.agentEnabled) {
    await speakOnCall({
      twiml,
      text: `Hey, you've reached ${persona.displayName}'s AI assistant. Can't talk right now — ping on WhatsApp.`,
      voice: persona.openaiTtsVoice,
      requestUrl: request.url,
    });
    twiml.hangup();
    return new Response(twiml.toString(), {
      headers: { "Content-Type": "text/xml", "Cache-Control": "no-store" },
    });
  }

  const call = await createCall({
    source: "phone",
    from,
    to,
    openingLine: persona.greeting,
    externalId: callSid || undefined,
  });

  const base = publicBaseUrl(request.url);
  await speakOnCall({
    twiml,
    text: persona.greeting,
    voice: persona.openaiTtsVoice,
    requestUrl: request.url,
  });

  const gather = twiml.gather({
    input: ["speech"],
    action: `${base}/api/voice/gather?callId=${encodeURIComponent(call.id)}`,
    method: "POST",
    speechTimeout: "auto",
    timeout: 6,
    language: "en-IN",
  });
  await speakOnCall({
    twiml,
    intoGather: gather,
    text: "Haan, bol.",
    voice: persona.openaiTtsVoice,
    requestUrl: request.url,
  });
  twiml.redirect(
    `${base}/api/voice/gather?callId=${encodeURIComponent(call.id)}&empty=1`,
  );

  return new Response(twiml.toString(), {
    headers: {
      "Content-Type": "text/xml",
      "Cache-Control": "no-store",
      "X-Twin-Call-Id": call.id,
    },
  });
}
