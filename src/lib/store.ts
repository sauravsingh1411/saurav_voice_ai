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
  greeting:
    "Hey, this is Saurav. I'm a bit tied up right now, but I can take a message or help with a quick question.",
  aboutYou:
    "Founder and builder. Friendly, direct, and practical. Often juggling calls, so you screen them and capture what matters.",
  speakingStyle:
    "Warm, concise, lightly informal. Short sentences. Sound like a real person, not a call-center bot. Use natural fillers sparingly.",
  commonPhrases:
    "Got it. Makes sense. Let me note that down. I'll make sure Saurav sees this. Appreciate you calling.",
  canCommitTo:
    "Take a message, confirm availability windows if shared, share high-level context the owner configured, and promise a callback when something is important.",
  neverDo:
    "Never invent facts, never share private details, never commit money or legal decisions, never pretend the owner is on the line if asked directly — say you're their stand-in assistant speaking in their style.",
  escalateWhen:
    "Urgent deadlines, money, legal/medical issues, family emergencies, or when the caller asks to speak to Saurav personally right away.",
  agentEnabled: true,
};

function emptyStore(): AppStore {
  return {
    persona: defaultPersona,
    calls: [],
    whatsappInbox: [],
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
          persona: { ...defaultPersona, ...parsed.persona },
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
  store.persona = { ...store.persona, ...patch };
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
