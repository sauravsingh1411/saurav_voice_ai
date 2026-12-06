import { randomUUID } from "crypto";
import { sql } from "./db";
import type {
  CallRecord,
  CallStats,
  PersonaSettings,
  TranscriptMessage,
  WhatsAppMessage,
} from "./types";
import { callOutcome } from "./call-outcome";
import { genderFromVoice, voiceFromGender } from "./voice";

export { callOutcome } from "./call-outcome";

/** Pre-built twin personality — user only sets name + numbers + voice gender. */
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
  openaiTtsVoice: "onyx",
  voiceGender: "male",
  agentEnabled: true,
  profileSaved: false,
};

const HIDES_AI =
  /never say you are an ai|you are saurav on this call|you ARE|never disclose|never pretend you are ai|this side\. Bata/i;
const MISSING_AI =
  /ai assistant|artificial|i'?m .*ai assistant|working for/i;

function withName(template: string, displayName: string) {
  return template.replace(/Saurav/g, displayName);
}

function migratePersona(raw: Partial<PersonaSettings> | undefined): PersonaSettings {
  const merged = { ...defaultPersona, ...(raw ?? {}) };
  const displayName = merged.displayName || defaultPersona.displayName;

  const greeting =
    !merged.greeting ||
    HIDES_AI.test(merged.greeting) ||
    !MISSING_AI.test(merged.greeting)
      ? withName(defaultPersona.greeting, displayName)
      : merged.greeting;

  const aboutYou =
    !merged.aboutYou || HIDES_AI.test(merged.aboutYou)
      ? defaultPersona.aboutYou
      : merged.aboutYou;

  const speakingStyle =
    !merged.speakingStyle || HIDES_AI.test(merged.speakingStyle)
      ? defaultPersona.speakingStyle
      : merged.speakingStyle;

  const boundaries =
    !merged.boundaries ||
    HIDES_AI.test(merged.boundaries) ||
    !/ai assistant|never pretend/i.test(merged.boundaries)
      ? withName(defaultPersona.boundaries, displayName)
      : merged.boundaries;

  const commonPhrases =
    !merged.commonPhrases || HIDES_AI.test(merged.commonPhrases)
      ? withName(defaultPersona.commonPhrases, displayName)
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

  return {
    displayName,
    ownerWhatsApp,
    personalPhone,
    twinPhone: merged.twinPhone ?? "",
    greeting,
    aboutYou,
    speakingStyle,
    commonPhrases,
    knowledge,
    boundaries,
    elevenLabsVoiceId: merged.elevenLabsVoiceId ?? "",
    openaiTtsVoice: voiceFromGender(voiceGender),
    voiceGender,
    agentEnabled: merged.agentEnabled !== false,
    profileSaved:
      Boolean(merged.profileSaved) ||
      Boolean(
        (merged.personalPhone || merged.ownerWhatsApp || merged.twinPhone)?.trim(),
      ),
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

export async function listPhoneCalls() {
  return (await listCalls()).filter((c) => c.source === "phone");
}

export async function getCallStats(): Promise<CallStats> {
  // Dashboard counts real phone calls only — never practice/demo.
  const calls = await listPhoneCalls();
  let picked = 0;
  let missed = 0;
  for (const call of calls) {
    const outcome = callOutcome(call);
    if (outcome === "missed") missed += 1;
    else picked += 1;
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
    answeredBy: "agent",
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
