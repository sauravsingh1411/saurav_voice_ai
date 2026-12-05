import { NextResponse } from "next/server";
import twilio from "twilio";
import { publicBaseUrl } from "@/lib/config";
import { createCall, getPersona } from "@/lib/store";

async function readTwilioForm(request: Request) {
  try {
    return await request.formData();
  } catch {
    return new FormData();
  }
}

export async function POST(request: Request) {
  const form = await readTwilioForm(request);
  const from = String(form.get("From") || "unknown");
  const to = String(form.get("To") || "standin");
  const callSid = String(form.get("CallSid") || "");

  const persona = await getPersona();
  const VoiceResponse = twilio.twiml.VoiceResponse;
  const twiml = new VoiceResponse();

  if (!persona.agentEnabled) {
    twiml.say(
      { voice: "Polly.Matthew" },
      `Hey, you've reached ${persona.displayName}. Can't talk right now — ping me on WhatsApp.`,
    );
    twiml.hangup();
    return new NextResponse(twiml.toString(), {
      headers: { "Content-Type": "text/xml" },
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
  twiml.say({ voice: "Polly.Matthew" }, persona.greeting);
  const gather = twiml.gather({
    input: ["speech"],
    action: `${base}/api/voice/gather?callId=${encodeURIComponent(call.id)}`,
    method: "POST",
    speechTimeout: "auto",
    timeout: 6,
    language: "en-IN",
  });
  gather.say({ voice: "Polly.Matthew" }, "Go ahead, I'm listening.");
  twiml.redirect(
    `${base}/api/voice/gather?callId=${encodeURIComponent(call.id)}&empty=1`,
  );

  return new NextResponse(twiml.toString(), {
    headers: {
      "Content-Type": "text/xml",
      "X-StandIn-Call-Id": call.id,
    },
  });
}

export async function GET(request: Request) {
  return POST(request);
}
