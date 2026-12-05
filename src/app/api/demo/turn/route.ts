import { NextResponse } from "next/server";
import { z } from "zod";
import { generateAgentReply } from "@/lib/agent";
import {
  appendTranscript,
  getCall,
  getPersona,
} from "@/lib/store";

const schema = z.object({
  callId: z.string().min(1),
  text: z.string().min(1).max(2000),
});

export async function POST(request: Request) {
  const json = await request.json().catch(() => ({}));
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const call = await getCall(parsed.data.callId);
  if (!call) {
    return NextResponse.json({ error: "Call not found" }, { status: 404 });
  }
  if (call.status !== "in_progress") {
    return NextResponse.json({ error: "Call is not active" }, { status: 409 });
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

  return NextResponse.json({
    call: updated,
    reply: reply.text,
    mode: reply.mode,
  });
}
