import twilio from "twilio";
import { generateAgentReply } from "@/lib/agent";
import { publicBaseUrl } from "@/lib/config";
import { requireTwilioSignature } from "@/lib/security";
import {
  appendTranscript,
  getCall,
  getPersona,
} from "@/lib/store";
import { speakOnCall } from "@/lib/twilio-speak";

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
      text: "Sorry, connection glitch — call me again in a bit.",
      voice: persona.openaiTtsVoice,
      requestUrl: request.url,
    });
    twiml.hangup();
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
