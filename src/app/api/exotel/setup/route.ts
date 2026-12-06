import { integrationStatus, publicBaseUrl } from "@/lib/config";
import { exotelFlowUrls, hasExotel } from "@/lib/exotel";
import { privateJson, requireAppUser } from "@/lib/security";

/** Owner-only: exact Exotel App Bazaar URLs for the talk loop. */
export async function GET(request: Request) {
  const user = await requireAppUser(request);
  if (user instanceof Response) return user;

  const urls = exotelFlowUrls(request.url);
  return privateJson({
    configured: hasExotel(),
    baseUrl: publicBaseUrl(request.url),
    integrations: integrationStatus(),
    flow: {
      step1_passthru_start: urls.incoming,
      step2_play_greeting: urls.greeting,
      step3_record: "Exotel Record applet (short silence timeout, e.g. 4–6s)",
      step4_passthru_turn: urls.turn,
      step5_play_reply: urls.reply,
      step6_loop: "Connect step5 back to step3 (Record) so talk continues",
      step7_passthru_end: urls.complete,
    },
    note: "No Voicebot needed. Wire a loop: Record → Turn URL (200) → Play reply → Record again. On Turn 302 → Complete URL → Hangup.",
  });
}
