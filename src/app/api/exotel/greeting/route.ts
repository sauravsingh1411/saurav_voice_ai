import { connection } from "next/server";
import { publicBaseUrl } from "@/lib/config";
import {
  assertExotelWebhook,
  exotelParams,
  hasExotel,
} from "@/lib/exotel";
import { audioPlayUrl } from "@/lib/security";
import { findCallByExternalId, getPersona } from "@/lib/store";
import { synthesizeSpeech } from "@/lib/tts";

/**
 * Exotel Greeting applet — paste this URL in "Read text like a robot".
 * Must return text/plain: either an audio URL or spoken text.
 * Also supports HEAD (Exotel probes before GET).
 */
async function buildGreetingBody(request: Request) {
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
  const text = call?.transcript[0]?.text || persona.greeting;

  const speech = await synthesizeSpeech({
    text,
    voice: persona.openaiTtsVoice,
  });

  if (speech.mode === "openai" && speech.audioId) {
    const playUrl = audioPlayUrl(publicBaseUrl(request.url), speech.audioId);
    if (playUrl) {
      return { status: 200, body: playUrl };
    }
  }

  return { status: 200, body: text };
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
  const result = await buildGreetingBody(request);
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
  const result = await buildGreetingBody(request);
  return plain(result.body, result.status);
}
