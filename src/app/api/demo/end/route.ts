import { NextResponse } from "next/server";
import { z } from "zod";
import { finishCall } from "@/lib/finish-call";
import { getCall } from "@/lib/store";

const schema = z.object({
  callId: z.string().min(1),
});

export async function POST(request: Request) {
  const json = await request.json().catch(() => ({}));
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const existing = await getCall(parsed.data.callId);
  if (!existing) {
    return NextResponse.json({ error: "Call not found" }, { status: 404 });
  }

  const result = await finishCall(parsed.data.callId);
  return NextResponse.json(result);
}
