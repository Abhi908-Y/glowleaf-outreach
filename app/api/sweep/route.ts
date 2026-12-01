import { NextResponse } from "next/server";
import { sweepAll } from "@/lib/run";

export const runtime = "nodejs";
export const maxDuration = 60;

// Called by the scheduler (GitHub Actions). Sends reminders, closes silent invitations, sends summaries.
async function handle(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ ok: true, swept: await sweepAll() });
}
export const POST = handle;
export const GET = handle;
