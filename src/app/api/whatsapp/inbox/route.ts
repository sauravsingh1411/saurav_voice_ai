import { privateJson, requireAppUser } from "@/lib/security";
import { listWhatsAppInbox } from "@/lib/store";

export async function GET(request: Request) {
  try {
    const user = await requireAppUser(request);
    if (user instanceof Response) return user;
    const messages = await listWhatsAppInbox();
    return privateJson({ messages });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not load WhatsApp inbox";
    return privateJson({ error: message }, { status: 500 });
  }
}
