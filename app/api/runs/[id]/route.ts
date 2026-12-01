import { NextResponse } from "next/server";
import { refresh } from "@/lib/run";
import { getView } from "@/lib/run";

export const runtime = "nodejs";
export const maxDuration = 60;

// The dashboard polls this. Each poll also reads new Gmail replies and runs reminders and cut-offs.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await refresh(id);
  const view = await getView(id);
  return view ? NextResponse.json(view) : NextResponse.json({ error: "Run not found" }, { status: 404 });
}
