import twilio from "twilio";
import { publicBaseUrl } from "@/lib/config";
import { requireTwilioSignature } from "@/lib/security";
import { createCall, getPersona } from "@/lib/store";
import { speakOnCall } from "@/lib/twilio-speak";

export async function POST(request: Request) {
  const verified = await requireTwilioSignature(request);
  if (verified instanceof Response) return verified;

  const from = verified.params.From || "unknown";
  const to = verified.params.To || "twin";
  const callSid = verified.params.CallSid || "";

  const persona = await getPersona();
  const VoiceResponse = twilio.twiml.VoiceResponse;
  const twiml = new VoiceResponse();

  if (!persona.agentEnabled) {
    await speakOnCall({
      twiml,
      text: `Hey, you've reached ${persona.displayName}. Can't talk right now — ping me on WhatsApp.`,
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
