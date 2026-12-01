import { NextResponse } from "next/server";
import { refresh } from "@/lib/run";
import { outcomeWorkbook } from "@/lib/outcome";
import { getView } from "@/lib/run";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await refresh(id);
  const view = await getView(id);
  if (!view) return NextResponse.json({ error: "Run not found" }, { status: 404 });
  return new Response(new Uint8Array(await outcomeWorkbook(view)), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="glowleaf-outcome-${id}.xlsx"`,
    },
  });
}
