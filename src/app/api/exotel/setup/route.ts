import { integrationStatus, publicBaseUrl } from "@/lib/config";
import { exotelFlowUrls, hasExotel } from "@/lib/exotel";
import { privateJson, requireAppUser } from "@/lib/security";

/** Owner-only: exact Exotel App Bazaar URLs to paste. */
export async function GET(request: Request) {
  const user = await requireAppUser(request);
  if (user instanceof Response) return user;

  const urls = exotelFlowUrls(request.url);
  return privateJson({
    configured: hasExotel(),
    baseUrl: publicBaseUrl(request.url),
    integrations: integrationStatus(),
    flow: {
      step1_passthru_incoming: urls.incoming,
      step2_play_greeting: urls.greeting,
      step3_record_or_voicemail: "Use Exotel Record or Voicemail applet",
      step4_passthru_complete: urls.complete,
      optional_voicebot: urls.voicebot,
    },
    note: "Full two-way spoken AI needs Exotel Voicebot enabled on your account (email hello@exotel.com). Until then: Greeting + Record + WhatsApp brief works and real calls show on the dashboard.",
  });
}
