import { privateJson, requireAppUser } from "@/lib/security";
import { listCalls } from "@/lib/store";

export async function GET(request: Request) {
  const user = await requireAppUser(request);
  if (user instanceof Response) return user;
  const calls = await listCalls();
  return privateJson({ calls });
}
