import { integrationStatus, publicBaseUrl } from "@/lib/config";
import {
  exotelFlowUrls,
  exotelWebhookSecret,
  hasExotel,
} from "@/lib/exotel";
import { privateJson, requireAppUser } from "@/lib/security";

/**
 * Live talk = Twilio speech agent (no Record/voicemail).
 * Exotel trial number should Connect/forward to your Twilio number.
 */
export async function GET(request: Request) {
  const user = await requireAppUser(request);
  if (user instanceof Response) return user;

  const base = publicBaseUrl(request.url);
  const urls = exotelFlowUrls(request.url);
  const secretReady = Boolean(exotelWebhookSecret());
  const twilioNumber = process.env.TWILIO_PHONE_NUMBER?.trim() || "";

  return privateJson({
    configured: hasExotel() && secretReady,
    baseUrl: base,
    integrations: integrationStatus(),
    twilioNumber,
    flow: {
      mode: "live-talk",
      step1: "In Twilio: set Voice webhook (POST) to the voice URL below",
      voiceWebhook: `${base}/api/voice/incoming`,
      statusWebhook: `${base}/api/voice/status`,
      step2: twilioNumber
        ? `In Exotel App Bazaar: one Connect applet → dial ${twilioNumber}`
        : "Add TWILIO_PHONE_NUMBER secret, then Connect your Exotel trial number to that Twilio number",
      step3: "Call Exotel trial + PIN → Twilio picks up → Krid talks live → hangs up when done",
      optional_log_passthru: urls.incoming,
    },
    note: "No greeting applet. No recording. Agent answers on Twilio speech, then hangs up when the chat ends.",
  });
}
