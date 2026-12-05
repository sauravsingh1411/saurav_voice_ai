import { randomUUID } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import OpenAI from "openai";
import { hasOpenAI } from "./config";

const AUDIO_DIR = path.join(process.cwd(), "data", "audio");

export const OPENAI_TTS_VOICES = [
  "alloy",
  "ash",
  "ballad",
  "coral",
  "echo",
  "fable",
  "nova",
  "onyx",
  "sage",
  "shimmer",
  "verse",
] as const;

export type OpenAiTtsVoice = (typeof OPENAI_TTS_VOICES)[number];

export function resolveTtsVoice(preferred?: string): OpenAiTtsVoice {
  const fromEnv = process.env.OPENAI_TTS_VOICE?.trim();
  const candidate = (preferred || fromEnv || "coral").toLowerCase();
  if ((OPENAI_TTS_VOICES as readonly string[]).includes(candidate)) {
    return candidate as OpenAiTtsVoice;
  }
  return "coral";
}

export async function synthesizeSpeech(input: {
  text: string;
  voice?: string;
}): Promise<{
  mode: "openai" | "unavailable";
  mimeType: string;
  audioBase64?: string;
  audioId?: string;
  bytes?: number;
}> {
  const text = input.text.trim();
  if (!text) {
    return { mode: "unavailable", mimeType: "audio/mpeg" };
  }

  if (!hasOpenAI()) {
    return { mode: "unavailable", mimeType: "audio/mpeg" };
  }

  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const voice = resolveTtsVoice(input.voice);
  const speech = await client.audio.speech.create({
    model: process.env.OPENAI_TTS_MODEL?.trim() || "tts-1",
    voice,
    input: text.slice(0, 4000),
    response_format: "mp3",
  });

  const buffer = Buffer.from(await speech.arrayBuffer());
  const audioId = randomUUID();

  try {
    await fs.mkdir(AUDIO_DIR, { recursive: true });
    await fs.writeFile(path.join(AUDIO_DIR, `${audioId}.mp3`), buffer);
  } catch {
    // Still return base64 even if disk write fails (ephemeral hosts).
  }

  return {
    mode: "openai",
    mimeType: "audio/mpeg",
    audioBase64: buffer.toString("base64"),
    audioId,
    bytes: buffer.length,
  };
}

export async function readSpeechFile(audioId: string) {
  const safe = audioId.replace(/[^a-zA-Z0-9-_]/g, "");
  if (!safe || safe !== audioId) return null;
  try {
    return await fs.readFile(path.join(AUDIO_DIR, `${safe}.mp3`));
  } catch {
    return null;
  }
}
