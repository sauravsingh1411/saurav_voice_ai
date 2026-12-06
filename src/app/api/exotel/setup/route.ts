import { integrationStatus, publicBaseUrl } from "@/lib/config";
import {
  exotelFlowUrls,
  exotelWebhookSecret,
  hasExotel,
} from "@/lib/exotel";
import { privateJson, requireAppUser } from "@/lib/security";

/**
 * Exotel-only live talk (no paid Twilio number).
 * Flow: pick up → agent speaks → listen (short Record as mic) → reply → loop → hang up.
 * Record is only the microphone for each turn — not a voicemail left for later.
 */
export async function GET(request: Request) {
  const user = await requireAppUser(request);
  if (user instanceof Response) return user;

  const base = publicBaseUrl(request.url);
  const urls = exotelFlowUrls(request.url);
  const secretReady = Boolean(exotelWebhookSecret());

  return privateJson({
    configured: hasExotel() && secretReady,
    baseUrl: base,
    integrations: integrationStatus(),
    flow: {
      mode: "exotel-only",
      step1_passthru_start: urls.incoming,
      step2_play_agent: urls.greeting,
      step3_listen: "Exotel Record (short) — this is the mic for each turn, not voicemail",
      step4_passthru_turn: urls.turn,
      step5_play_reply: urls.reply,
      step6_loop: "Arrow: Play reply → back to Record (keep talking)",
      step7_end: `On Turn HTTP 302 → ${urls.complete} → Hangup`,
    },
    note: "No Twilio number. No paid add-on. Agent starts on pick-up; when the chat ends, Krid hangs up.",
  });
}
