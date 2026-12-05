import { randomUUID } from "crypto";
import twilio from "twilio";
import { hasTwilio } from "./config";
import { addWhatsAppMessage, getPersona, updateCall } from "./store";
import type { CallSummary, TranscriptMessage } from "./types";
import { formatWhatsAppBody } from "./agent";

function normalizeWhatsAppTo(raw: string) {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("whatsapp:")) return trimmed;
  return `whatsapp:${trimmed}`;
}

export async function deliverCallBrief(input: {
  callId: string;
  from: string;
  summary: CallSummary;
  transcript: TranscriptMessage[];
}) {
  const persona = await getPersona();
  const body = formatWhatsAppBody({
    persona,
    from: input.from,
    summary: input.summary,
    transcript: input.transcript,
  });

  const toNumber =
    persona.ownerWhatsApp.trim() ||
    process.env.OWNER_WHATSAPP_TO?.trim() ||
    "";

  if (!toNumber) {
    await updateCall(input.callId, {
      whatsappStatus: "skipped",
      whatsappPreview: body,
      whatsappError: "No owner WhatsApp number configured.",
    });
    return {
      status: "skipped" as const,
      body,
      error: "No owner WhatsApp number configured.",
    };
  }

  const fromWhatsApp =
    process.env.TWILIO_WHATSAPP_FROM?.trim() ||
    process.env.TWILIO_WHATSAPP_NUMBER?.trim() ||
    "";

  if (hasTwilio() && fromWhatsApp) {
    try {
      const client = twilio(
        process.env.TWILIO_ACCOUNT_SID!,
        process.env.TWILIO_AUTH_TOKEN!,
      );
      await client.messages.create({
        from: normalizeWhatsAppTo(fromWhatsApp),
        to: normalizeWhatsAppTo(toNumber),
        body,
      });
      await addWhatsAppMessage({
        id: randomUUID(),
        callId: input.callId,
        to: toNumber,
        body,
        status: "sent",
        createdAt: new Date().toISOString(),
      });
      await updateCall(input.callId, {
        whatsappStatus: "sent",
        whatsappPreview: body,
      });
      return { status: "sent" as const, body };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "WhatsApp send failed";
      await addWhatsAppMessage({
        id: randomUUID(),
        callId: input.callId,
        to: toNumber,
        body,
        status: "failed",
        createdAt: new Date().toISOString(),
      });
      await updateCall(input.callId, {
        whatsappStatus: "failed",
        whatsappPreview: body,
        whatsappError: message,
      });
      return { status: "failed" as const, body, error: message };
    }
  }

  await addWhatsAppMessage({
    id: randomUUID(),
    callId: input.callId,
    to: toNumber,
    body,
    status: "mocked",
    createdAt: new Date().toISOString(),
  });
  await updateCall(input.callId, {
    whatsappStatus: "mocked",
    whatsappPreview: body,
  });
  return { status: "mocked" as const, body };
}
