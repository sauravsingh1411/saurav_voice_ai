import { connection } from "next/server";
import { publicBaseUrl } from "@/lib/config";
import {
  assertExotelWebhook,
  exotelParams,
  hasExotel,
} from "@/lib/exotel";
import { audioPlayUrl } from "@/lib/security";
import { findCallByExternalId, getPersona, updateCall } from "@/lib/store";
import { synthesizeSpeech } from "@/lib/tts";

/**
 * Exotel Greeting applet for AI replies — paste as dynamic URL.
 * Returns text/plain audio URL (or fallback spoken text).
 */
async function buildReplyBody(request: Request) {
  if (!hasExotel()) {
    return { status: 503, body: "Exotel not configured" };
  }
  const gate = assertExotelWebhook(request);
  if (!gate.ok) {
    return { status: 401, body: gate.error };
  }

  const params = exotelParams(request);
  const persona = await getPersona();
  const call = params.callSid
    ? await findCallByExternalId(params.callSid)
    : null;

  let audioId = call?.pendingReplyAudioId;
  let fallbackText = persona.greeting;

  if (!audioId) {
    const lastAgent = [...(call?.transcript || [])]
      .reverse()
      .find((m) => m.role === "agent");
    fallbackText = lastAgent?.text || persona.greeting;
    const speech = await synthesizeSpeech({
      text: fallbackText,
      voice: persona.openaiTtsVoice,
    });
    audioId = speech.audioId;
    if (call && audioId) {
      await updateCall(call.id, { pendingReplyAudioId: audioId });
    }
  }

  if (audioId) {
    const playUrl = audioPlayUrl(publicBaseUrl(request.url), audioId);
    if (playUrl) {
      if (call) {
        await updateCall(call.id, { pendingReplyAudioId: undefined });
      }
      return { status: 200, body: playUrl };
    }
  }

  return { status: 200, body: fallbackText };
}

function plain(body: string, status: number) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export async function HEAD(request: Request) {
  await connection();
  const result = await buildReplyBody(request);
  return new Response(null, {
    status: result.status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(request: Request) {
  await connection();
  const result = await buildReplyBody(request);
  return plain(result.body, result.status);
}
