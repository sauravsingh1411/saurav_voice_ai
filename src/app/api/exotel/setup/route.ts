import { integrationStatus, publicBaseUrl } from "@/lib/config";
import {
  exotelFlowUrls,
  exotelWebhookSecret,
  hasExotel,
} from "@/lib/exotel";
import { privateJson, requireAppUser } from "@/lib/security";

/**
 * Simple Exotel Flow Builder setup (matches applets on their screen).
 * First live slice: Passthru → Greeting → Hangup (agent speaks on pick-up).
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
    secretReady,
    needsSecret: !secretReady,
    flow: {
      mode: "exotel-simple",
      passthruUrl: urls.incoming,
      greetingUrl: urls.greeting,
      steps: [
        "Click the Passthru already on Call Start → paste Passthru URL → GET → Apply",
        "Drag Greeting under it → choose Read text / dynamic URL → paste Greeting URL → Apply",
        "Drag Hangup after Greeting → click SAVE (top right)",
        "Call your Exotel trial number — agent should pick up and speak",
      ],
    },
    note: "No Play button on your screen — Greeting is the play step. Two-way talk comes after this works.",
  });
}
