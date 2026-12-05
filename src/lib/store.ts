import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";
import type {
  AppStore,
  CallRecord,
  PersonaSettings,
  TranscriptMessage,
  WhatsAppMessage,
} from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const STORE_PATH = path.join(DATA_DIR, "store.json");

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

function emptyStore(): AppStore {
  return {
    persona: defaultPersona,
    calls: [],
    whatsappInbox: [],
  };
}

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

  return {
    displayName: merged.displayName || defaultPersona.displayName,
    ownerWhatsApp: merged.ownerWhatsApp ?? "",
    personalPhone: merged.personalPhone ?? "",
    twinPhone: merged.twinPhone ?? "",
    greeting,
    aboutYou,
    speakingStyle: merged.speakingStyle || defaultPersona.speakingStyle,
    commonPhrases,
    knowledge,
    boundaries: boundariesFixed,
    elevenLabsVoiceId: merged.elevenLabsVoiceId ?? "",
    openaiTtsVoice: merged.openaiTtsVoice || defaultPersona.openaiTtsVoice,
    agentEnabled: merged.agentEnabled ?? true,
  };
}

declare global {
  // eslint-disable-next-line no-var
  var __standinStore: AppStore | undefined;
  // eslint-disable-next-line no-var
  var __standinStorePromise: Promise<AppStore> | undefined;
}

async function ensureLoaded(): Promise<AppStore> {
  if (globalThis.__standinStore) return globalThis.__standinStore;
  if (!globalThis.__standinStorePromise) {
    globalThis.__standinStorePromise = (async () => {
      try {
        const raw = await fs.readFile(STORE_PATH, "utf8");
        const parsed = JSON.parse(raw) as AppStore;
        globalThis.__standinStore = {
          persona: migratePersona(parsed.persona),
          calls: parsed.calls ?? [],
          whatsappInbox: parsed.whatsappInbox ?? [],
        };
      } catch {
        globalThis.__standinStore = emptyStore();
      }
      return globalThis.__standinStore!;
    })();
  }
  return globalThis.__standinStorePromise;
}

async function persist(store: AppStore) {
  globalThis.__standinStore = store;
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(STORE_PATH, JSON.stringify(store, null, 2), "utf8");
  } catch {
    // Ephemeral hosts may not allow writes; memory still works for the session.
  }
}

export async function getStore() {
  return ensureLoaded();
}

export async function getPersona() {
  const store = await ensureLoaded();
  return store.persona;
}

export async function updatePersona(patch: Partial<PersonaSettings>) {
  const store = await ensureLoaded();
  store.persona = migratePersona({ ...store.persona, ...patch });
  await persist(store);
  return store.persona;
}

export async function listCalls() {
  const store = await ensureLoaded();
  return [...store.calls].sort((a, b) =>
    b.startedAt.localeCompare(a.startedAt),
  );
}

export async function getCall(id: string) {
  const store = await ensureLoaded();
  return store.calls.find((c) => c.id === id);
}

export async function findCallByExternalId(externalId: string) {
  const store = await ensureLoaded();
  return store.calls.find((c) => c.externalId === externalId);
}

export async function createCall(input: {
  source: CallRecord["source"];
  from: string;
  to: string;
  status?: CallRecord["status"];
  openingLine?: string;
  externalId?: string;
}) {
  const store = await ensureLoaded();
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
  store.calls.unshift(call);
  await persist(store);
  return call;
}

export async function appendTranscript(
  callId: string,
  role: TranscriptMessage["role"],
  text: string,
) {
  const store = await ensureLoaded();
  const call = store.calls.find((c) => c.id === callId);
  if (!call) return null;
  const message: TranscriptMessage = {
    id: randomUUID(),
    role,
    text: text.trim(),
    at: new Date().toISOString(),
  };
  call.transcript.push(message);
  await persist(store);
  return call;
}

export async function updateCall(
  callId: string,
  patch: Partial<CallRecord>,
) {
  const store = await ensureLoaded();
  const idx = store.calls.findIndex((c) => c.id === callId);
  if (idx < 0) return null;
  store.calls[idx] = { ...store.calls[idx], ...patch };
  await persist(store);
  return store.calls[idx];
}

export async function listWhatsAppInbox() {
  const store = await ensureLoaded();
  return [...store.whatsappInbox].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
}

export async function addWhatsAppMessage(message: WhatsAppMessage) {
  const store = await ensureLoaded();
  store.whatsappInbox.unshift(message);
  await persist(store);
  return message;
}
