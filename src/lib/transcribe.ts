import OpenAI from "openai";
import { hasOpenAI } from "./config";

export async function transcribeAudio(input: {
  buf: Buffer;
  filename?: string;
  contentType?: string;
}) {
  if (!hasOpenAI()) {
    return {
      text: "",
      mode: "unavailable" as const,
    };
  }

  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const file = new File([new Uint8Array(input.buf)], input.filename || "caller.mp3", {
    type: input.contentType || "audio/mpeg",
  });

  const result = await client.audio.transcriptions.create({
    file,
    model: process.env.OPENAI_TRANSCRIBE_MODEL?.trim() || "whisper-1",
    language: "en",
  });

  return {
    text: (result.text || "").trim(),
    mode: "openai" as const,
  };
}
