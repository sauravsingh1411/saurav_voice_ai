import { connection, NextResponse } from "next/server";
import { listCalls } from "@/lib/store";

export async function GET() {
  await connection();
  const calls = await listCalls();
  return NextResponse.json({ calls });
}
