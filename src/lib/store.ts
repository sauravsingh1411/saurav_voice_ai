import { randomUUID } from "crypto";
import { sql } from "./db";
import type {
  CallRecord,
  PersonaSettings,
  TranscriptMessage,
  WhatsAppMessage,
} from "./types";

export const defaultPersona: PersonaSettings = {
  displayName: "Saurav",
  ownerWhatsApp: "",
  personalPhone: "",
  twinPhone: "",
  greeting:
    "Hey — I'm Saurav's AI assistant. I can help and I'll make sure he gets everything. Bol, kaise help karun?",
  aboutYou:
    "Saurav is a founder/builder — chill but sharp. Hindi-English mix is fine. The assistant mirrors that tone while clearly being AI.",
  speakingStyle:
    "Natural phone energy. Short turns. Light fillers like 'haan', 'got it', 'acha'. Warm and clear — still disclose you are an AI assistant.",
  commonPhrases:
    "Haan bol. Theek hai. Got it. Acha, samajh gaya. I'll note that for Saurav. Send a WhatsApp if easier.",
  knowledge:
    "Share only what you know from this profile. If unsure about schedules, money, or commitments, say you'll note it for Saurav to confirm.",
  boundaries:
    "Never invent bank details, OTPs, passwords, or legal promises. Always be clear you are an AI assistant for Saurav — never pretend to be him.",
  elevenLabsVoiceId: "",
  openaiTtsVoice: "coral",
  agentEnabled: true,
};

const LEGACY_BUSY_GREETING =
  "Hey, this is Saurav. I'm a bit tied up right now, but I can take a message or help with a quick question.";

function migratePersona(raw: Partial<PersonaSettings> | undefined): PersonaSettings {
  const merged = { ...defaultPersona, ...(raw ?? {}) };
  const greeting =
    !merged.greeting ||
    merged.greeting === LEGACY_BUSY_GREETING ||
    /tied up|take a message|stand-in|screening|this side\. Bol, kya scene/i.test(
      merged.greeting,
    ) ||
    (/saurav this side|main hi hoon/i.test(merged.greeting) &&
      !/ai assistant|artificial/i.test(merged.greeting))
      ? defaultPersona.greeting
      : merged.greeting;
  const aboutYou =
    !merged.aboutYou ||
    /screen them|stand-in|You are Saurav\.|On the call you ARE/i.test(
      merged.aboutYou,
    )
      ? defaultPersona.aboutYou
      : merged.aboutYou;
  const boundariesFixed =
    !merged.boundaries ||
    /Never say you are an AI|you ARE Saurav|never pretend the owner/i.test(
      merged.boundaries,
    )
      ? defaultPersona.boundaries
      : merged.boundaries;
  const commonPhrases =
    !merged.commonPhrases || /make sure Saurav sees/i.test(merged.commonPhrases)
      ? defaultPersona.commonPhrases
      : merged.commonPhrases;
  const knowledge =
    merged.knowledge ||
    (typeof (raw as { canCommitTo?: string } | undefined)?.canCommitTo === "string"
      ? defaultPersona.knowledge
      : defaultPersona.knowledge);

  const ownerWhatsApp =
    merged.ownerWhatsApp?.trim() ||
    process.env.OWNER_WHATSAPP_TO?.trim() ||
    "";
  const personalPhone =
    merged.personalPhone?.trim() ||
    process.env.OWNER_PERSONAL_PHONE?.trim() ||
    "";

  return {
    displayName: merged.displayName || defaultPersona.displayName,
    ownerWhatsApp,
    personalPhone,
    twinPhone: merged.twinPhone ?? "",
    greeting,
    aboutYou,
    speakingStyle: merged.speakingStyle || defaultPersona.speakingStyle,
    commonPhrases,
    knowledge,
    boundaries: boundariesFixed,
    elevenLabsVoiceId: merged.elevenLabsVoiceId ?? "",
    openaiTtsVoice: merged.openaiTtsVoice || defaultPersona.openaiTtsVoice,
    // Practice mode must never be blocked by a stale false flag.
    agentEnabled: merged.agentEnabled !== false,
  };
}

export async function getStore() {
  const persona = await getPersona();
  const calls = await listCalls();
  const whatsappInbox = await listWhatsAppInbox();
  return { persona, calls, whatsappInbox };
}

export async function getPersona() {
  const rows = await sql<{ data: PersonaSettings }>(
    "select data from persona where id = 1",
  );
  if (rows[0]?.data) {
    return migratePersona(rows[0].data);
  }
  const persona = migratePersona(defaultPersona);
  await sql(
    `insert into persona (id, data) values (1, $1::jsonb)
     on conflict (id) do nothing`,
    [JSON.stringify(persona)],
  );
  return persona;
}

export async function updatePersona(patch: Partial<PersonaSettings>) {
  const current = await getPersona();
  const next = migratePersona({ ...current, ...patch });
  await sql(
    `insert into persona (id, data, updated_at)
     values (1, $1::jsonb, now())
     on conflict (id) do update set data = excluded.data, updated_at = now()`,
    [JSON.stringify(next)],
  );
  return next;
}

export async function listCalls() {
  const rows = await sql<{ data: CallRecord }>(
    "select data from calls order by started_at desc",
  );
  return rows.map((r) => r.data);
}

export async function getCall(id: string) {
  const rows = await sql<{ data: CallRecord }>(
    "select data from calls where id = $1",
    [id],
  );
  return rows[0]?.data;
}

export async function findCallByExternalId(externalId: string) {
  const rows = await sql<{ data: CallRecord }>(
    "select data from calls where external_id = $1 limit 1",
    [externalId],
  );
  return rows[0]?.data;
}

export async function createCall(input: {
  source: CallRecord["source"];
  from: string;
  to: string;
  status?: CallRecord["status"];
  openingLine?: string;
  externalId?: string;
}) {
  const call: CallRecord = {
    id: randomUUID(),
    source: input.source,
    status: input.status ?? "in_progress",
    from: input.from,
    to: input.to,
    externalId: input.externalId,
    startedAt: new Date().toISOString(),
    transcript: [],
    whatsappStatus: "pending",
  };
  if (input.openingLine) {
    call.transcript.push({
      id: randomUUID(),
      role: "agent",
      text: input.openingLine,
      at: new Date().toISOString(),
    });
  }
  await sql(
    `insert into calls (id, data, started_at, external_id)
     values ($1, $2::jsonb, $3::timestamptz, $4)`,
    [call.id, JSON.stringify(call), call.startedAt, call.externalId ?? null],
  );
  return call;
}

export async function appendTranscript(
  callId: string,
  role: TranscriptMessage["role"],
  text: string,
) {
  const call = await getCall(callId);
  if (!call) return null;
  const message: TranscriptMessage = {
    id: randomUUID(),
    role,
    text: text.trim(),
    at: new Date().toISOString(),
  };
  call.transcript.push(message);
  await sql("update calls set data = $1::jsonb where id = $2", [
    JSON.stringify(call),
    callId,
  ]);
  return call;
}

export async function updateCall(callId: string, patch: Partial<CallRecord>) {
  const call = await getCall(callId);
  if (!call) return null;
  const next = { ...call, ...patch };
  await sql(
    `update calls
     set data = $1::jsonb,
         external_id = $2
     where id = $3`,
    [JSON.stringify(next), next.externalId ?? null, callId],
  );
  return next;
}

export async function listWhatsAppInbox() {
  const rows = await sql<{ data: WhatsAppMessage }>(
    "select data from whatsapp_inbox order by created_at desc",
  );
  return rows.map((r) => r.data);
}

export async function addWhatsAppMessage(message: WhatsAppMessage) {
  await sql(
    `insert into whatsapp_inbox (id, call_id, data, created_at)
     values ($1, $2, $3::jsonb, $4::timestamptz)
     on conflict (id) do update set data = excluded.data`,
    [
      message.id,
      message.callId,
      JSON.stringify(message),
      message.createdAt,
    ],
  );
  return message;
}
