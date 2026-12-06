import twilio from "twilio";
import { generateAgentReply } from "@/lib/agent";
import { conversationShouldEnd } from "@/lib/conversation";
import { publicBaseUrl } from "@/lib/config";
import { finishCall } from "@/lib/finish-call";
import { checkRateLimit, requireTwilioSignature } from "@/lib/security";
import {
  appendTranscript,
  getCall,
  getPersona,
} from "@/lib/store";
import { speakOnCall } from "@/lib/twilio-speak";

const MAX_CALLER_TURNS = 8;

async function hangupWithBrief(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  twiml: any,
  callId: string,
  text: string,
  voice: string | undefined,
  requestUrl: string,
) {
  await speakOnCall({
    twiml,
    text,
    voice,
    requestUrl,
  });
  twiml.hangup();
  await finishCall(callId).catch(() => undefined);
}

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
    await hangupWithBrief(
      twiml,
      call.id,
      `Thanks — I'll make sure ${persona.displayName} gets this. Bye.`,
      persona.openaiTtsVoice,
      request.url,
    );
    return new Response(twiml.toString(), {
      headers: { "Content-Type": "text/xml", "Cache-Control": "no-store" },
    });
  }

  if (!speechResult) {
    // Second empty in a row → hang up. First empty → ask once more.
    if (empty) {
      await hangupWithBrief(
        twiml,
        call.id,
        "No worries — call again anytime. Bye.",
        persona.openaiTtsVoice,
        request.url,
      );
      return new Response(twiml.toString(), {
        headers: { "Content-Type": "text/xml", "Cache-Control": "no-store" },
      });
    }

    const gather = twiml.gather({
      input: ["speech"],
      action: `${base}/api/voice/gather?callId=${encodeURIComponent(call.id)}`,
      method: "POST",
      speechTimeout: "auto",
      timeout: 5,
      language: "en-IN",
      actionOnEmptyResult: true,
    });
    await speakOnCall({
      twiml,
      intoGather: gather,
      text: "Missed that — one more time?",
      voice: persona.openaiTtsVoice,
      requestUrl: request.url,
    });
    twiml.redirect(
      `${base}/api/voice/gather?callId=${encodeURIComponent(call.id)}&empty=1`,
    );
    return new Response(twiml.toString(), {
      headers: { "Content-Type": "text/xml", "Cache-Control": "no-store" },
    });
  }

  await appendTranscript(call.id, "caller", speechResult);

  if (conversationShouldEnd(speechResult)) {
    await hangupWithBrief(
      twiml,
      call.id,
      `Theek hai — I'll make sure ${persona.displayName} gets this. Bye.`,
      persona.openaiTtsVoice,
      request.url,
    );
    return new Response(twiml.toString(), {
      headers: { "Content-Type": "text/xml", "Cache-Control": "no-store" },
    });
  }

  const refreshed = await getCall(call.id);
  const reply = await generateAgentReply({
    persona,
    transcript: refreshed?.transcript ?? call.transcript,
    latestCallerText: speechResult,
  });
  await appendTranscript(call.id, "agent", reply.text);

  if (conversationShouldEnd(reply.text) || callerTurns + 1 >= MAX_CALLER_TURNS) {
    await hangupWithBrief(
      twiml,
      call.id,
      reply.text,
      persona.openaiTtsVoice,
      request.url,
    );
    return new Response(twiml.toString(), {
      headers: { "Content-Type": "text/xml", "Cache-Control": "no-store" },
    });
  }

  const gather = twiml.gather({
    input: ["speech"],
    action: `${base}/api/voice/gather?callId=${encodeURIComponent(call.id)}`,
    method: "POST",
    speechTimeout: "auto",
    timeout: 5,
    language: "en-IN",
    actionOnEmptyResult: true,
  });
  await speakOnCall({
    twiml,
    intoGather: gather,
    text: reply.text,
    voice: persona.openaiTtsVoice,
    requestUrl: request.url,
  });
  twiml.redirect(
    `${base}/api/voice/gather?callId=${encodeURIComponent(call.id)}&empty=1`,
  );

  return new Response(twiml.toString(), {
    headers: { "Content-Type": "text/xml", "Cache-Control": "no-store" },
  });
}
