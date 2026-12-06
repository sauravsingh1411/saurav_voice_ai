import { connection } from "next/server";
import { publicBaseUrl } from "@/lib/config";
import {
  assertExotelWebhook,
  exotelParams,
  hasExotel,
} from "@/lib/exotel";
import { audioPlayUrl } from "@/lib/security";
import {
  findCallByExternalId,
  getPersona,
} from "@/lib/store";
import { synthesizeSpeech } from "@/lib/tts";

/**
 * Exotel Play applet "dynamic URL".
 * Returns/redirects to an MP3 of the AI greeting for this call.
 */
export async function GET(request: Request) {
  await connection();
  if (!hasExotel()) {
    return new Response("Exotel not configured", { status: 503 });
  }
  const gate = assertExotelWebhook(request);
  if (!gate.ok) {
    return new Response(gate.error, { status: 401 });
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
      return Response.redirect(playUrl, 302);
    }
  }

  // Fallback: Exotel Play can read { text } JSON on some applet versions.
  return Response.json(
    { text },
    { headers: { "Cache-Control": "no-store" } },
  );
}
