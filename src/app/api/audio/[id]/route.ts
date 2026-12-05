import { connection } from "next/server";
import { privateJson, verifyAudioAccess } from "@/lib/security";
import { readSpeechFile } from "@/lib/tts";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  await connection();
  const { id } = await context.params;
  const url = new URL(request.url);
  const exp = Number(url.searchParams.get("exp") || "0");
  const sig = url.searchParams.get("sig") || "";

  if (!verifyAudioAccess(id, exp, sig)) {
    return privateJson({ error: "Unauthorized audio request" }, { status: 401 });
  }

  const file = await readSpeechFile(id);
  if (!file) {
    return privateJson({ error: "Audio not found" }, { status: 404 });
  }

  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "audio/mpeg",
      "Cache-Control": "private, max-age=300",
    },
  });
}
