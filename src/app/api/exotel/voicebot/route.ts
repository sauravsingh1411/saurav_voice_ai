import { connection } from "next/server";

/** Legacy stub — talk loop uses Play/Record/Turn instead of Voicebot. */
export async function GET() {
  await connection();
  return Response.json(
    {
      ok: true,
      message:
        "Use the Play → Record → /api/exotel/turn → Play reply loop. Voicebot is optional.",
    },
    { status: 200 },
  );
}
