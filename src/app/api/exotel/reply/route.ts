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
 * Exotel Play applet — plays the latest AI reply for this CallSid.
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

  let audioId = call?.pendingReplyAudioId;
  if (!audioId) {
    const lastAgent = [...(call?.transcript || [])]
      .reverse()
      .find((m) => m.role === "agent");
    const text = lastAgent?.text || persona.greeting;
    const speech = await synthesizeSpeech({
      text,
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
      return Response.redirect(playUrl, 302);
    }
  }

  return Response.json(
    { text: persona.greeting },
    { headers: { "Cache-Control": "no-store" } },
  );
}
