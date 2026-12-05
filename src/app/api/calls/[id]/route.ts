import { privateJson, requireAppUser } from "@/lib/security";
import { getCall } from "@/lib/store";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await requireAppUser(request);
  if (user instanceof Response) return user;

  const { id } = await context.params;
  const call = await getCall(id);
  if (!call) {
    return privateJson({ error: "Call not found" }, { status: 404 });
  }
  return privateJson({ call });
}
