import { privateJson, requireAppUser } from "@/lib/security";
import { listPhoneCalls } from "@/lib/store";

export async function GET(request: Request) {
  try {
    const user = await requireAppUser(request);
    if (user instanceof Response) return user;
    // Real phone calls only — practice/demo never appear here.
    const calls = await listPhoneCalls();
    return privateJson({ calls });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not load calls";
    return privateJson({ error: message }, { status: 500 });
  }
}
