import { NextResponse } from "next/server";
import { extendRun } from "@/lib/run";

export const runtime = "nodejs";

// POST: add five minutes to this campaign's countdown (the dashboard's Extend button).
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const run = await extendRun(id);
  return run ? NextResponse.json({ ok: true, extendedMs: run.extendedMs }) : NextResponse.json({ error: "Run not found or already finished" }, { status: 404 });
}
