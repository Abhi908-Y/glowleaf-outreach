import { templateWorkbook } from "@/lib/sample";

export const runtime = "nodejs";

export async function GET() {
  return new Response(new Uint8Array(await templateWorkbook()), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": 'attachment; filename="Glowleaf_Input_Template.xlsx"',
    },
  });
}
