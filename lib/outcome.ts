// The result workbook: Summary (one row per invitation), Outbox (every email), Escalations.
import ExcelJS from "exceljs";
import { lifecycle, OUTCOME_LABEL, outcomeOf, statusLabel, type Outcome } from "./lifecycle";
import { summaryLine } from "./rules";
import type { getView } from "./run";

type View = NonNullable<Awaited<ReturnType<typeof getView>>>;

export async function outcomeWorkbook(v: View): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const iso = (t: number) => new Date(t).toISOString();

  const sum = wb.addWorksheet("Summary");
  sum.addRow(["invite_id", "status", "fee", "creator_id", "creator", "email", "note", "line", "status_label", "manager_email"]);
  for (const i of v.invites) {
    const fee = i.status === "CONFIRMED" && i.agreedFee !== null ? i.agreedFee : "-";
    sum.addRow([i.inviteId, i.status, fee, i.creator.id, i.creator.name, i.creator.email, i.lastEvent, summaryLine(i), statusLabel(i), i.managerEmail]);
  }

  // Totals: the numbers a manager asks for first
  const L = lifecycle(v.invites, v.mails);
  const tot = wb.addWorksheet("Totals");
  tot.addRow(["Measure", "Value"]);
  const num = (n: number) => n;
  [
    ["Offers sent", L.offers],
    ["Creators who replied", L.replied],
    ["Never replied", L.neverReplied],
    ["Reconnecting emails sent (one per silent creator, the most the brief allows)", L.reminded],
    ["Replied after the reconnecting email", L.repliedAfterReminder],
    ["Asked for more than the maximum, countered once at the maximum", L.countered],
    ["", ""],
    ["ONBOARDED (confirmed) creators", L.onboarded],
    ["Total agreed fees (INR)", num(L.total)],
    ["Average agreed fee (INR)", L.average],
    ["Same creators at their standard fee (INR)", L.atStandard],
    ["Extra paid above standard through negotiation (INR)", L.extraVsStandard],
    ["Approved ceiling for the same creators (INR)", L.ceiling],
    ["", ""],
    ["HOW EVERY INVITATION ENDED", ""],
    ...(Object.keys(OUTCOME_LABEL) as Outcome[]).filter((o) => L.byOutcome[o]).map((o) => [OUTCOME_LABEL[o], L.byOutcome[o]]),
  ].forEach((r) => tot.addRow(r));

  const onb = wb.addWorksheet("Onboarded creators");
  onb.addRow(["invite_id", "creator_id", "creator", "email", "niche", "campaign", "deliverables", "post_deadline", "standard_fee", "agreed_fee", "difference_vs_standard", "how_agreed"]);
  for (const i of v.invites.filter((x) => x.status === "CONFIRMED" && x.agreedFee !== null)) {
    onb.addRow([i.inviteId, i.creator.id, i.creator.name, i.creator.email, i.creator.niche, i.campaign, i.deliverables, i.postDeadline, i.creator.standardFee, i.agreedFee, (i.agreedFee ?? 0) - i.creator.standardFee, OUTCOME_LABEL[outcomeOf(i)]]);
  }

  const out = wb.addWorksheet("Outbox");
  out.addRow(["time (UTC)", "direction", "invite_id", "from", "to", "subject", "kind", "status", "body"]);
  for (const m of v.mails) out.addRow([iso(m.at), m.direction, m.inviteId ?? "", m.from, m.to, m.subject, m.kind, m.status + (m.error ? `: ${m.error}` : ""), m.body]);

  const mgr = wb.addWorksheet("By manager");
  mgr.addRow(["manager_email", "creators", "confirmed", "denied", "no_response", "needs_team_review", "missing_data", "total_agreed_fees", "summary_emailed"]);
  for (const m of [...new Set(v.invites.map((i) => i.managerEmail))]) {
    const mine = v.invites.filter((i) => i.managerEmail === m);
    const n = (st: string) => mine.filter((i) => i.status === st).length;
    const sentSummary = v.managerSummaries.find((x) => x.manager.toLowerCase() === m.toLowerCase());
    mgr.addRow([m, mine.length, n("CONFIRMED"), n("DECLINED"), n("NO_RESPONSE"), n("ESCALATED"), n("MISSING_DATA"), mine.reduce((t, i) => t + (i.status === "CONFIRMED" ? i.agreedFee ?? 0 : 0), 0), sentSummary ? (sentSummary.mailStatus === "failed" ? "failed" : "yes") : "not yet"]);
  }

  const esc = wb.addWorksheet("Escalations");
  esc.addRow(["invite_id", "creator", "manager_email", "reason"]);
  for (const i of v.invites.filter((x) => x.status === "ESCALATED")) esc.addRow([i.inviteId, i.creator.name, i.managerEmail, i.escalationReason ?? ""]);

  const md = wb.addWorksheet("Missing data");
  md.addRow(["invite_id", "creator_id", "creator", "email", "campaign", "deliverables", "post_deadline", "manager_email", "what_is_missing"]);
  for (const i of v.invites.filter((x) => x.status === "MISSING_DATA")) md.addRow([i.inviteId, i.creator.id, i.creator.name, i.creator.email, i.campaign, i.deliverables, i.postDeadline, i.managerEmail, (i.missing ?? []).join(", ")]);

  for (const ws of wb.worksheets) {
    ws.getRow(1).font = { bold: true };
    ws.columns.forEach((c) => (c.width = 26));
  }
  out.getColumn(9).width = 80;
  tot.getColumn(1).width = 78;
  onb.getColumn(12).width = 56;
  return Buffer.from(await wb.xlsx.writeBuffer());
}
