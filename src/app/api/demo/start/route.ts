import { z } from "zod";
import {
  checkRateLimit,
  privateJson,
  requireAppUser,
} from "@/lib/security";
import { createCall, getPersona, updatePersona } from "@/lib/store";
import { synthesizeSpeech } from "@/lib/tts";

const schema = z.object({
  from: z.string().min(3).max(40).default("+91 98XXX XXX01"),
});

export async function POST(request: Request) {
  try {
    const user = await requireAppUser(request);
    if (user instanceof Response) return user;

    const limit = checkRateLimit({
      key: `demo-start:${user.sub}`,
      limit: 20,
      windowMs: 60 * 60 * 1000,
    });
    if (!limit.ok) {
      return privateJson(
        { error: "Too many practice calls. Try again later." },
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

    let persona = await getPersona();
    if (!persona.agentEnabled) {
      persona = await updatePersona({ agentEnabled: true });
    }

    const call = await createCall({
      source: "demo",
      from: parsed.data.from,
      to: "demo-twin",
      openingLine: persona.greeting,
    });

    let audio = null;
    try {
      const speech = await synthesizeSpeech({
        text: persona.greeting,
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
      // Practice still works without voice audio.
    }

    return privateJson({ call, audio });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not start practice call";
    return privateJson({ error: message }, { status: 500 });
  }
}
