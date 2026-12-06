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

async function saveInbox(input: {
  callId: string;
  to: string;
  body: string;
  status: "mocked" | "sent" | "failed";
}) {
  await addWhatsAppMessage({
    id: randomUUID(),
    callId: input.callId,
    to: input.to || "you",
    body: input.body,
    status: input.status,
    createdAt: new Date().toISOString(),
  });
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
    await saveInbox({
      callId: input.callId,
      to: "you (add WhatsApp number in profile)",
      body,
      status: "mocked",
    });
    await updateCall(input.callId, {
      whatsappStatus: "mocked",
      whatsappPreview: body,
      whatsappError:
        "Brief saved in Twin inbox. Add your WhatsApp number + Twilio WhatsApp sender to deliver to phone.",
    });
    return {
      status: "mocked" as const,
      body,
      note: "Brief saved in Twin. Add WhatsApp number in Your style to deliver to your phone.",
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
      await saveInbox({
        callId: input.callId,
        to: toNumber,
        body,
        status: "sent",
      });
      await updateCall(input.callId, {
        whatsappStatus: "sent",
        whatsappPreview: body,
      });
      return { status: "sent" as const, body };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "WhatsApp send failed";
      await saveInbox({
        callId: input.callId,
        to: toNumber,
        body,
        status: "failed",
      });
      await updateCall(input.callId, {
        whatsappStatus: "failed",
        whatsappPreview: body,
        whatsappError: message,
      });
      return {
        status: "failed" as const,
        body,
        error: message,
        note: "Phone WhatsApp failed — brief is still saved in Twin inbox.",
      };
    }
  }

  await saveInbox({
    callId: input.callId,
    to: toNumber,
    body,
    status: "mocked",
  });
  await updateCall(input.callId, {
    whatsappStatus: "mocked",
    whatsappPreview: body,
  });
  return {
    status: "mocked" as const,
    body,
    note: "Brief saved in Twin. Add TWILIO_WHATSAPP_FROM secret to send to your phone.",
  };
}
