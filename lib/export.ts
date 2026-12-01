// Downloads for the Outreach and Replies tabs: one Excel sheet each.
import ExcelJS from "exceljs";
import type { getView } from "./run";

type View = NonNullable<Awaited<ReturnType<typeof getView>>>;

export async function exportWorkbook(v: View, kind: "outreach" | "replies"): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(kind === "outreach" ? "Outreach" : "Replies");
  const byId = new Map(v.invites.map((i) => [i.inviteId, i]));
  const iso = (t: number) => new Date(t).toISOString().replace("T", " ").slice(0, 19);

  if (kind === "outreach") {
    ws.columns = ["#", "Time (UTC)", "Invite", "Creator", "Email", "Subject", "Type", "Delivery", "Message"].map((header, i) => ({ header, width: [5, 20, 10, 22, 30, 52, 12, 18, 90][i] }));
    v.mails
      .filter((m) => m.direction === "out" && m.inviteId && !["escalation", "summary", "validation"].includes(m.kind))
      .forEach((m, i) => {
        const inv = byId.get(m.inviteId!);
        ws.addRow([i + 1, iso(m.at), m.inviteId, inv?.creator.name ?? "", m.to, m.subject, m.kind.replace("_", " "), m.status === "simulated" ? "recorded, not delivered" : m.status + (m.error ? `: ${m.error}` : ""), m.body]);
      });
  } else {
    ws.columns = ["#", "Time (UTC)", "Invite", "Creator", "From", "Reply", "Status now", "What happened"].map((header, i) => ({ header, width: [5, 20, 10, 22, 30, 80, 14, 60][i] }));
    v.mails
      .filter((m) => m.direction === "in")
      .forEach((m, i) => {
        const inv = m.inviteId ? byId.get(m.inviteId) : undefined;
        ws.addRow([i + 1, iso(m.at), m.inviteId ?? "", inv?.creator.name ?? "", m.from, m.body, inv?.status ?? "", inv?.lastEvent ?? ""]);
      });
  }
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.eachRow((row) => (row.alignment = { vertical: "top", wrapText: true }));
  return Buffer.from(await wb.xlsx.writeBuffer());
}
