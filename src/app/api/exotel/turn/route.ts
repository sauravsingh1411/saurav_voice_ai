import { generateAgentReply } from "@/lib/agent";
import { conversationShouldEnd } from "@/lib/conversation";
import {
  assertExotelWebhook,
  exotelParams,
  fetchExotelRecording,
  hasExotel,
} from "@/lib/exotel";
import { finishCall } from "@/lib/finish-call";
import { checkRateLimit } from "@/lib/security";
import {
  appendTranscript,
  findCallByExternalId,
  getCall,
  getPersona,
  updateCall,
} from "@/lib/store";
import { synthesizeSpeech } from "@/lib/tts";
import { transcribeAudio } from "@/lib/transcribe";

const MAX_CALLER_TURNS = 8;

/**
 * After Exotel Record applet: transcribe → AI reply → store audio for Play.
 * HTTP 200 → continue loop (Play reply → Record again)
 * HTTP 302 → go to hangup / complete path in App Bazaar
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
  if (!call || call.source !== "phone") {
    return new Response("call not found", { status: 404 });
  }

  const spend = checkRateLimit({
    key: `phone-openai:call:${call.id}`,
    limit: MAX_CALLER_TURNS,
    windowMs: 60 * 60 * 1000,
  });
  const callerTurns = call.transcript.filter((m) => m.role === "caller").length;
  if (!spend.ok || callerTurns >= MAX_CALLER_TURNS) {
    return new Response("done", { status: 302 });
  }

  let callerText = "";
  if (params.recordingUrl) {
    try {
      const recording = await fetchExotelRecording(params.recordingUrl);
      const transcript = await transcribeAudio({
        buf: recording.buf,
        contentType: recording.contentType,
        filename: "caller.mp3",
      });
      callerText = transcript.text;
    } catch {
      callerText = "";
    }
  }
  if (!callerText && params.digits) {
    callerText = `Keypad: ${params.digits}`;
  }
  if (!callerText) {
    // Empty recording — ask again via reply path
    const persona = await getPersona();
    const nudge = "Missed that — bol once more?";
    const speech = await synthesizeSpeech({
      text: nudge,
      voice: persona.openaiTtsVoice,
    });
    await updateCall(call.id, {
      pendingReplyAudioId: speech.audioId,
    });
    await appendTranscript(call.id, "agent", nudge);
    return new Response("retry", { status: 200 });
  }

  await appendTranscript(call.id, "caller", callerText);

  if (conversationShouldEnd(callerText)) {
    await finishCall(call.id).catch(() => undefined);
    return new Response("hangup", { status: 302 });
  }

  const refreshed = await getCall(call.id);
  const persona = await getPersona();
  const reply = await generateAgentReply({
    persona,
    transcript: refreshed?.transcript ?? call.transcript,
    latestCallerText: callerText,
  });
  await appendTranscript(call.id, "agent", reply.text);

  const speech = await synthesizeSpeech({
    text: reply.text,
    voice: persona.openaiTtsVoice,
  });
  await updateCall(call.id, {
    pendingReplyAudioId: speech.audioId,
  });

  const nextTurns = callerTurns + 1;
  if (conversationShouldEnd(reply.text) || nextTurns >= MAX_CALLER_TURNS) {
    // Play final line via reply applet, then 302 path should hang up after Play if wired;
    // mark done so next turn ends. Prefer ending after this reply is played:
    return new Response("last", { status: 200 });
  }

  return new Response("ok", { status: 200 });
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
