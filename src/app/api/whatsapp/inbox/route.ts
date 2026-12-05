import { privateJson, requireAppUser } from "@/lib/security";
import { listWhatsAppInbox } from "@/lib/store";

export async function GET(request: Request) {
  const user = await requireAppUser(request);
  if (user instanceof Response) return user;
  const messages = await listWhatsAppInbox();
  return privateJson({ messages });
}
