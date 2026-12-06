import twilio from "twilio";
import { generateAgentReply } from "@/lib/agent";
import { publicBaseUrl } from "@/lib/config";
import { checkRateLimit, requireTwilioSignature } from "@/lib/security";
import {
  appendTranscript,
  getCall,
  getPersona,
  updateCall,
} from "@/lib/store";
import { speakOnCall } from "@/lib/twilio-speak";

const MAX_CALLER_TURNS = 8;

export async function POST(request: Request) {
  const verified = await requireTwilioSignature(request);
  if (verified instanceof Response) return verified;

  const url = new URL(request.url);
  const callId = url.searchParams.get("callId") || "";
  const empty = url.searchParams.get("empty") === "1";
  const speechResult = (verified.params.SpeechResult || "").trim();

  const VoiceResponse = twilio.twiml.VoiceResponse;
  const twiml = new VoiceResponse();
  const base = publicBaseUrl(request.url);
  const persona = await getPersona();

  const call = callId ? await getCall(callId) : null;
  if (!call || call.source !== "phone") {
    await speakOnCall({
      twiml,
      text: "Sorry, connection glitch — call again in a bit.",
      voice: persona.openaiTtsVoice,
      requestUrl: request.url,
    });
    twiml.hangup();
    return new Response(twiml.toString(), {
      headers: { "Content-Type": "text/xml", "Cache-Control": "no-store" },
    });
  }

  const spendLimit = checkRateLimit({
    key: `phone-openai:call:${call.id}`,
    limit: MAX_CALLER_TURNS,
    windowMs: 60 * 60 * 1000,
  });
  const globalLimit = checkRateLimit({
    key: "phone-openai:turns",
    limit: 120,
    windowMs: 60 * 60 * 1000,
  });

  const callerTurns = call.transcript.filter((m) => m.role === "caller").length;
  if (!spendLimit.ok || !globalLimit.ok || callerTurns >= MAX_CALLER_TURNS) {
    await speakOnCall({
      twiml,
      text: `Thanks — I've noted this for ${persona.displayName}. Please WhatsApp if there's more. Bye.`,
      voice: persona.openaiTtsVoice,
      requestUrl: request.url,
    });
    twiml.hangup();
    if (call.status === "in_progress") {
      await updateCall(call.id, {
        status: "completed",
        endedAt: new Date().toISOString(),
      });
    }
    return new Response(twiml.toString(), {
      headers: { "Content-Type": "text/xml", "Cache-Control": "no-store" },
    });
  }

  if (!speechResult && empty) {
    await speakOnCall({
      twiml,
      text: "Missed that — one more time, bol.",
      voice: persona.openaiTtsVoice,
      requestUrl: request.url,
    });
  } else if (speechResult) {
    await appendTranscript(call.id, "caller", speechResult);
    const refreshed = await getCall(call.id);
    const reply = await generateAgentReply({
      persona,
      transcript: refreshed?.transcript ?? call.transcript,
      latestCallerText: speechResult,
    });
    await appendTranscript(call.id, "agent", reply.text);
    await speakOnCall({
      twiml,
      text: reply.text,
      voice: persona.openaiTtsVoice,
      requestUrl: request.url,
    });
  } else {
    await speakOnCall({
      twiml,
      text: "Still here — bol na.",
      voice: persona.openaiTtsVoice,
      requestUrl: request.url,
    });
  }

  const nextTurns =
    (await getCall(call.id))?.transcript.filter((m) => m.role === "caller")
      .length ?? callerTurns + (speechResult ? 1 : 0);

  if (nextTurns >= MAX_CALLER_TURNS) {
    await speakOnCall({
      twiml,
      text: `Got it — I'll make sure ${persona.displayName} gets this. Take care.`,
      voice: persona.openaiTtsVoice,
      requestUrl: request.url,
    });
    twiml.hangup();
    return new Response(twiml.toString(), {
      headers: { "Content-Type": "text/xml", "Cache-Control": "no-store" },
    });
  }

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
    text: "Haan.",
    voice: persona.openaiTtsVoice,
    requestUrl: request.url,
  });
  await speakOnCall({
    twiml,
    text: "Theek hai, catch you later.",
    voice: persona.openaiTtsVoice,
    requestUrl: request.url,
  });
  twiml.hangup();

  return new Response(twiml.toString(), {
    headers: { "Content-Type": "text/xml", "Cache-Control": "no-store" },
  });
}
