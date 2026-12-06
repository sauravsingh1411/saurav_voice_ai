import { connection } from "next/server";
import {
  assertExotelWebhook,
  hasExotel,
} from "@/lib/exotel";

/**
 * Exotel Voicebot applet can call an HTTPS URL that returns { url: "wss://..." }.
 * Grok Build hosting does not expose a durable public WebSocket yet, so we
 * return a clear 501 until Voicebot streaming is hosted.
 */
export async function GET(request: Request) {
  await connection();
  if (!hasExotel()) {
    return Response.json({ error: "Exotel not configured" }, { status: 503 });
  }
  const gate = assertExotelWebhook(request);
  if (!gate.ok) {
    return Response.json({ error: gate.error }, { status: 401 });
  }

  return Response.json(
    {
      error:
        "Two-way Voicebot streaming is not enabled on this host yet. Use Play + Record flow for now, or ask to add a WSS worker after Exotel enables Voicebot on your account.",
    },
    { status: 501 },
  );
}
