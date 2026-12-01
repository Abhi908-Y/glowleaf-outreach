import { NextResponse } from "next/server";
import { refresh } from "@/lib/run";
import { exportWorkbook } from "@/lib/export";
import { getView } from "@/lib/run";

export const runtime = "nodejs";
export const maxDuration = 60;

// GET /api/runs/<id>/export?kind=outreach|replies
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const kind = new URL(req.url).searchParams.get("kind") === "replies" ? "replies" : "outreach";
  await refresh(id);
  const view = await getView(id);
  if (!view) return NextResponse.json({ error: "Run not found" }, { status: 404 });
  return new Response(new Uint8Array(await exportWorkbook(view, kind)), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="glowleaf-${kind}-${id}.xlsx"`,
    },
  });
}
