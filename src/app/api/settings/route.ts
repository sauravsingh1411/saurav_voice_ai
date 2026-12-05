import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { integrationStatus } from "@/lib/config";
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
  agentEnabled: z.boolean().optional(),
});

export async function GET() {
  await connection();
  const persona = await getPersona();
  return NextResponse.json({
    persona,
    integrations: integrationStatus(),
  });
}

export async function PUT(request: Request) {
  const body = await request.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid settings", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const persona = await updatePersona(parsed.data);
  return NextResponse.json({
    persona,
    integrations: integrationStatus(),
  });
}
