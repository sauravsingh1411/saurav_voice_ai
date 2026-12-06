import { randomUUID } from "crypto";
import { sql } from "./db";
import type {
  CallRecord,
  CallStats,
  PersonaSettings,
  TranscriptMessage,
  WhatsAppMessage,
} from "./types";
import { genderFromVoice, voiceFromGender } from "./voice";

/** Pre-built twin personality — user only sets name + numbers + voice gender. */
export const defaultPersona: PersonaSettings = {
  displayName: "Saurav",
  ownerWhatsApp: "",
  personalPhone: "",
  twinPhone: "",
  greeting: "Haan bol, Saurav this side. Bata — kya scene hai?",
  aboutYou:
    "Founder/builder. Chill but sharp. Comfortable in Hindi-English mix. Answers his own phone naturally.",
  speakingStyle:
    "Natural phone energy. Short turns. Light fillers like 'haan', 'theek hai', 'got it', 'acha'. Warm, confident, never stiff or corporate.",
  commonPhrases:
    "Haan bol. Theek hai. Got it. Acha, samajh gaya. Bata na. Let's do this. Sound — send WhatsApp.",
  knowledge:
    "Answer from what you know. If unsure on schedules, money, or hard commitments, say you'll confirm and get back.",
  boundaries:
    "Never invent bank details, OTPs, passwords, or legal promises. Never say you are an AI, bot, or assistant. You are Saurav on this call.",
  elevenLabsVoiceId: "",
  openaiTtsVoice: "onyx",
  voiceGender: "male",
  agentEnabled: true,
};

const AI_DISCLOSURE =
  /ai assistant|artificial|i'?m .*'?s ai|not them in person|working for/i;

function migratePersona(raw: Partial<PersonaSettings> | undefined): PersonaSettings {
  const merged = { ...defaultPersona, ...(raw ?? {}) };

  const greeting =
    !merged.greeting || AI_DISCLOSURE.test(merged.greeting)
      ? defaultPersona.greeting.replace(/Saurav/g, merged.displayName || "Saurav")
      : merged.greeting;

  const aboutYou =
    !merged.aboutYou || AI_DISCLOSURE.test(merged.aboutYou)
      ? defaultPersona.aboutYou
      : merged.aboutYou;

  const speakingStyle =
    !merged.speakingStyle || /disclose|ai assistant/i.test(merged.speakingStyle)
      ? defaultPersona.speakingStyle
      : merged.speakingStyle;

  const boundaries =
    !merged.boundaries ||
    /Always be clear you are an AI|never pretend to be him/i.test(merged.boundaries)
      ? defaultPersona.boundaries.replace(/Saurav/g, merged.displayName || "Saurav")
      : merged.boundaries;

  const commonPhrases =
    !merged.commonPhrases || /I'll note that for|AI assistant/i.test(merged.commonPhrases)
      ? defaultPersona.commonPhrases
      : merged.commonPhrases;

  const knowledge = merged.knowledge?.trim()
    ? merged.knowledge
    : defaultPersona.knowledge;

  const voiceGender =
    merged.voiceGender === "female" || merged.voiceGender === "male"
      ? merged.voiceGender
      : genderFromVoice(merged.openaiTtsVoice);

  const ownerWhatsApp =
    merged.ownerWhatsApp?.trim() ||
    process.env.OWNER_WHATSAPP_TO?.trim() ||
    "";
  const personalPhone =
    merged.personalPhone?.trim() ||
    process.env.OWNER_PERSONAL_PHONE?.trim() ||
    "";

  const displayName = merged.displayName || defaultPersona.displayName;

  return {
    displayName,
    ownerWhatsApp,
    personalPhone,
    twinPhone: merged.twinPhone ?? "",
    greeting: greeting.includes("Saurav") && displayName !== "Saurav"
      ? greeting.replace(/Saurav/g, displayName)
      : greeting,
    aboutYou,
    speakingStyle,
    commonPhrases,
    knowledge,
    boundaries: boundaries.replace(/Saurav/g, displayName),
    elevenLabsVoiceId: merged.elevenLabsVoiceId ?? "",
    openaiTtsVoice: voiceFromGender(voiceGender),
    voiceGender,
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

export async function getCallStats(): Promise<CallStats> {
  const calls = await listCalls();
  let picked = 0;
  let missed = 0;
  for (const call of calls) {
    const callerTurns = call.transcript.filter((m) => m.role === "caller").length;
    if (call.status === "failed") {
      missed += 1;
    } else if (call.status === "completed" && callerTurns === 0) {
      missed += 1;
    } else if (
      call.status === "completed" ||
      call.status === "in_progress" ||
      call.status === "ringing"
    ) {
      if (call.status === "ringing" && callerTurns === 0) missed += 1;
      else picked += 1;
    }
  }
  return {
    received: calls.length,
    picked,
    missed,
  };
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
