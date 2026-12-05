import { NextResponse } from "next/server";
import { z } from "zod";
import { createCall, getPersona } from "@/lib/store";

const schema = z.object({
  from: z.string().min(3).max(40).default("+91 98XXX XXX01"),
});

export async function POST(request: Request) {
  const json = await request.json().catch(() => ({}));
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const persona = await getPersona();
  if (!persona.agentEnabled) {
    return NextResponse.json(
      { error: "Agent is disabled in settings." },
      { status: 403 },
    );
  }

  const call = await createCall({
    source: "demo",
    from: parsed.data.from,
    to: "demo-standin",
    openingLine: persona.greeting,
  });

  return NextResponse.json({ call });
}
