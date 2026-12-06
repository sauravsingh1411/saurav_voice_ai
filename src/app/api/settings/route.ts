import { z } from "zod";
import { integrationStatus } from "@/lib/config";
import { privateJson, requireAppUser } from "@/lib/security";
import { getCallStats, getPersona, updatePersona } from "@/lib/store";
import type { PersonaSettings } from "@/lib/types";
import { voiceFromGender } from "@/lib/voice";

const patchSchema = z.object({
  displayName: z.string().min(1).max(80).optional(),
  ownerWhatsApp: z.string().max(40).optional(),
  personalPhone: z.string().max(40).optional(),
  twinPhone: z.string().max(40).optional(),
  voiceGender: z.enum(["male", "female"]).optional(),
  agentEnabled: z.boolean().optional(),
});

export async function GET(request: Request) {
  try {
    const user = await requireAppUser(request);
    if (user instanceof Response) return user;

    const [persona, stats] = await Promise.all([getPersona(), getCallStats()]);
    return privateJson({
      persona,
      stats,
      integrations: integrationStatus(),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not load settings";
    return privateJson({ error: message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const user = await requireAppUser(request);
    if (user instanceof Response) return user;

    const body = await request.json().catch(() => null);
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return privateJson(
        { error: "Invalid settings", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const current = await getPersona();
    const displayName =
      (parsed.data.displayName || current.displayName).trim() || "Saurav";
    const voiceGender = parsed.data.voiceGender || current.voiceGender;
    const patch: Partial<PersonaSettings> = {
      ...parsed.data,
      voiceGender,
      openaiTtsVoice: voiceFromGender(voiceGender),
      greeting: `Hey — I'm ${displayName}'s AI assistant. I can help and I'll make sure they get everything. Bol, kaise help karun?`,
      boundaries: `Never invent bank details, OTPs, passwords, or legal promises. Always be clear you are an AI assistant for ${displayName} — never pretend to be them.`,
      profileSaved: true,
    };

    const persona = await updatePersona(patch);
    const stats = await getCallStats();
    return privateJson({
      persona,
      stats,
      integrations: integrationStatus(),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not save settings";
    return privateJson({ error: message }, { status: 500 });
  }
}
