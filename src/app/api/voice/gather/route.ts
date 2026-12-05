import { NextResponse } from "next/server";
import twilio from "twilio";
import { generateAgentReply } from "@/lib/agent";
import { publicBaseUrl } from "@/lib/config";
import {
  appendTranscript,
  getCall,
  getPersona,
} from "@/lib/store";

export async function POST(request: Request) {
  const url = new URL(request.url);
  const callId = url.searchParams.get("callId") || "";
  const empty = url.searchParams.get("empty") === "1";
  const form = await request.formData();
  const speech = String(form.get("SpeechResult") || "").trim();

  const VoiceResponse = twilio.twiml.VoiceResponse;
  const twiml = new VoiceResponse();
  const base = publicBaseUrl(request.url);

  const call = callId ? await getCall(callId) : null;
  if (!call) {
    twiml.say(
      { voice: "Polly.Matthew" },
      "Sorry, I lost the call context. Please try again later.",
    );
    twiml.hangup();
    return new NextResponse(twiml.toString(), {
      headers: { "Content-Type": "text/xml" },
    });
  }

  if (!speech && empty) {
    twiml.say(
      { voice: "Polly.Matthew" },
      "I didn't catch that. One more try — go ahead.",
    );
  } else if (speech) {
    await appendTranscript(call.id, "caller", speech);
    const refreshed = await getCall(call.id);
    const persona = await getPersona();
    const reply = await generateAgentReply({
      persona,
      transcript: refreshed?.transcript ?? call.transcript,
      latestCallerText: speech,
    });
    await appendTranscript(call.id, "agent", reply.text);
    twiml.say({ voice: "Polly.Matthew" }, reply.text);
  } else {
    twiml.say(
      { voice: "Polly.Matthew" },
      "Still here. Tell me what I should pass along.",
    );
  }

  const gather = twiml.gather({
    input: ["speech"],
    action: `${base}/api/voice/gather?callId=${encodeURIComponent(call.id)}`,
    method: "POST",
    speechTimeout: "auto",
    timeout: 6,
    language: "en-IN",
  });
  gather.say({ voice: "Polly.Matthew" }, "I'm listening.");
  twiml.say(
    { voice: "Polly.Matthew" },
    "Thanks for calling. I'll send a summary over WhatsApp now.",
  );
  twiml.hangup();

  return new NextResponse(twiml.toString(), {
    headers: { "Content-Type": "text/xml" },
  });
}
