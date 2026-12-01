import { NextResponse } from "next/server";
import { disconnectGmail } from "@/lib/gmail";

export const runtime = "nodejs";

// Operator only: needs the scheduler secret, so nobody can switch sending off from the public site.
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  await disconnectGmail();
  return NextResponse.json({ ok: true });
}
