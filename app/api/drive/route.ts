import { after, NextResponse } from "next/server";
import { cfg } from "@/lib/config";
import { driveChain } from "@/lib/run";

export const runtime = "nodejs";
export const maxDuration = 300;

// Continues a run's background loop in a fresh function (each one lives under five minutes). Called by the run
// itself with the scheduler secret, and answers at once so the caller is not held up.
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { runId } = await req.json().catch(() => ({}));
  if (typeof runId !== "string") return NextResponse.json({ error: "runId required" }, { status: 400 });
  after(() => driveChain(runId, cfg.appUrl() || new URL(req.url).origin));
  return NextResponse.json({ ok: true }, { status: 202 });
}
