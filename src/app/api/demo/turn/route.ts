import { z } from "zod";
import { generateAgentReply } from "@/lib/agent";
import {
  checkRateLimit,
  privateJson,
  requireAppUser,
} from "@/lib/security";
import {
  appendTranscript,
  getCall,
  getPersona,
} from "@/lib/store";
import { synthesizeSpeech } from "@/lib/tts";

const schema = z.object({
  callId: z.string().min(1).max(80),
  text: z.string().min(1).max(2000),
});

export async function POST(request: Request) {
  try {
    const user = await requireAppUser(request);
    if (user instanceof Response) return user;

    const limit = checkRateLimit({
      key: `demo-turn:${user.sub}`,
      limit: 60,
      windowMs: 60 * 60 * 1000,
    });
    if (!limit.ok) {
      return privateJson(
        { error: "Too many practice turns. Try again later." },
        {
          status: 429,
          headers: { "Retry-After": String(limit.retryAfterSec) },
        },
      );
    }

    const json = await request.json().catch(() => ({}));
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      return privateJson({ error: "Invalid request" }, { status: 400 });
    }

    const call = await getCall(parsed.data.callId);
    if (!call) {
      return privateJson(
        {
          error:
            "Practice call not found. Start a new practice call and try again.",
        },
        { status: 404 },
      );
    }
    if (call.status !== "in_progress") {
      return privateJson({ error: "Call is not active" }, { status: 409 });
    }
    if (call.source !== "demo") {
      return privateJson({ error: "Not a practice call" }, { status: 403 });
    }

    await appendTranscript(call.id, "caller", parsed.data.text);
    const refreshed = await getCall(call.id);
    const persona = await getPersona();
    const reply = await generateAgentReply({
      persona,
      transcript: refreshed?.transcript ?? call.transcript,
      latestCallerText: parsed.data.text,
    });
    const updated = await appendTranscript(call.id, "agent", reply.text);

    let audio = null;
    try {
      const speech = await synthesizeSpeech({
        text: reply.text,
        voice: persona.openaiTtsVoice,
      });
      if (speech.mode === "openai" && speech.audioBase64) {
        audio = {
          mimeType: speech.mimeType,
          base64: speech.audioBase64,
          voice: persona.openaiTtsVoice || "coral",
        };
      }
    } catch {
      // Text reply is enough for practice.
    }

    return privateJson({
      call: updated,
      reply: reply.text,
      mode: reply.mode,
      audio,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Practice turn failed";
    return privateJson({ error: message }, { status: 500 });
  }
}
