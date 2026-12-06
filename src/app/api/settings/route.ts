import { z } from "zod";
import { integrationStatus } from "@/lib/config";
import { privateJson, requireAppUser } from "@/lib/security";
import { getPersona, updatePersona } from "@/lib/store";

const patchSchema = z.object({
  displayName: z.string().min(1).max(80).optional(),
  ownerWhatsApp: z.string().max(40).optional(),
  personalPhone: z.string().max(40).optional(),
  twinPhone: z.string().max(40).optional(),
  greeting: z.string().max(500).optional(),
  aboutYou: z.string().max(2000).optional(),
  speakingStyle: z.string().max(1000).optional(),
  commonPhrases: z.string().max(1000).optional(),
  knowledge: z.string().max(3000).optional(),
  boundaries: z.string().max(2000).optional(),
  elevenLabsVoiceId: z.string().max(120).optional(),
  openaiTtsVoice: z.string().max(40).optional(),
  agentEnabled: z.boolean().optional(),
});

export async function GET(request: Request) {
  try {
    const user = await requireAppUser(request);
    if (user instanceof Response) return user;

    const persona = await getPersona();
    return privateJson({
      persona,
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
    const persona = await updatePersona(parsed.data);
    return privateJson({
      persona,
      integrations: integrationStatus(),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not save settings";
    return privateJson({ error: message }, { status: 500 });
  }
}
