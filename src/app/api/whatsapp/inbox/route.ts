import { connection, NextResponse } from "next/server";
import { listWhatsAppInbox } from "@/lib/store";

export async function GET() {
  await connection();
  const messages = await listWhatsAppInbox();
  return NextResponse.json({ messages });
}
