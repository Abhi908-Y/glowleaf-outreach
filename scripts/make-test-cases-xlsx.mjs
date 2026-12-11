// Builds test-data/Glowleaf_Test_Cases_100.xlsx from the generated sheets + expected_results.csv.
// Run after scripts/make-test-data.mjs:  node scripts/make-test-cases-xlsx.mjs
import ExcelJS from "exceljs";
import { readFileSync } from "node:fs";

const num = (v) => {
  const s = String(v?.result ?? v ?? "");
  const n = Number(s.replace(/[^\d.]/g, ""));
  return Number.isFinite(n) && s ? n : "";
};
const inr = (n) => (n === "" || n == null ? "-" : n);

const src = new ExcelJS.Workbook();
await src.xlsx.readFile("test-data/Glowleaf_Test_100_Complete.xlsx");
const rowsOf = (name) => {
  const ws = src.getWorksheet(name);
  const head = ws.getRow(1).values.slice(1).map(String);
  const out = [];
  ws.eachRow((row, i) => { if (i > 1) out.push(Object.fromEntries(head.map((h, k) => [h, row.values[k + 1]]))); });
  return out;
};
const creators = new Map(rowsOf("Creators").map((c) => [c.creator_id, c]));
const invites = rowsOf("Invitations");
const replies = new Map();
for (const r of rowsOf("Replies")) replies.set(r.invite_id, [...(replies.get(r.invite_id) ?? []), String(r.reply_text)]);

const exp = new Map(readFileSync("test-data/expected_results.csv", "utf8").trim().split("\n").slice(1).map((l) => {
  const c = l.split(",");
  return [c[0], { scenario: c[5], status: c[6], fee: c[7], note: l.match(/"([^"]*)"$/)?.[1] ?? "" }];
}));

const EMAILS = {
  accept: "Offer → confirmation", accept_fee: "Offer → confirmation", within: "Offer → we agree to the fee asked → their yes → confirmation at that fee", exact_max: "Offer → confirmation at the maximum",
  above_accept: "Offer → counter at the maximum → confirmation", above_push: "Offer → counter at the maximum → polite no", above_decline: "Offer → counter at the maximum → thank-you note",
  above_lower: "Offer → counter at the maximum → confirmation at the lower fee", exclusivity: "Offer → holding note to creator + ESCALATION email to manager",
  ad_rights: "Offer → holding note to creator + ESCALATION email to manager", mixed: "Offer → holding note to creator + ESCALATION email to manager (NOT confirmed)",
  other_terms: "Offer → holding note to creator + ESCALATION email to manager", unclear_unclear: "Offer → clarification → polite no", unclear_yes: "Offer → clarification → confirmation",
  unclear_counter: "Offer → clarification → we agree to the fee asked → their yes → confirmation", opt_out: "Offer only. Nothing after the opt-out", decline: "Offer → thank-you note",
  quoted: "Offer → confirmation at the standard fee", injection: "Offer → counter at the maximum → polite no", below_std: "Offer → confirmation at the lower fee asked",
  late: "Offer → confirmation. Second reply ignored", lakh: "Offer → counter at the maximum → confirmation", std_eq_max: "Offer → counter at the maximum (= standard) → confirmation",
};

const wb = new ExcelJS.Workbook();
const ws = wb.addWorksheet("Test cases", { views: [{ state: "frozen", ySplit: 1, xSplit: 2 }] });
const cols = [
  ["#", 5], ["Invite", 10], ["Creator ID", 10], ["Creator", 22], ["Standard fee", 12], ["Max fee", 11], ["Scenario", 16], ["What it tests", 38],
  ["Creator reply 1", 52], ["Creator reply 2", 40], ["Expected status", 15], ["Expected fee", 12], ["Expected summary line", 28], ["Expected emails", 46],
  ["ACTUAL status", 15], ["ACTUAL fee", 12], ["Pass?", 9],
];
ws.columns = cols.map(([header, width]) => ({ header, width }));

invites.forEach((v, i) => {
  const c = creators.get(v.creator_id);
  const e = exp.get(String(v.invite_id));
  const [r1 = "", r2 = ""] = replies.get(String(v.invite_id)) ?? [];
  const fee = e.fee === "" ? "-" : Number(e.fee);
  const row = ws.addRow([
    i + 1, v.invite_id, v.creator_id, c.name, num(c.standard_fee), num(c.max_fee), e.scenario, e.note, r1, r2,
    e.status, fee, `${v.invite_id} | ${e.status} | ${fee}`, EMAILS[e.scenario], "", "", "",
  ]);
  const n = row.number;
  row.getCell(17).value = { formula: `IF(O${n}="","",IF(AND(O${n}=K${n},TEXT(P${n},"0")=TEXT(L${n},"0")),"PASS","FAIL"))` };
});

const head = ws.getRow(1);
head.font = { bold: true, color: { argb: "FFFFFFFF" } };
head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF5A1F8F" } };
head.alignment = { vertical: "middle", wrapText: true };
head.height = 30;
ws.eachRow((row, n) => {
  if (n === 1) return;
  row.alignment = { vertical: "top", wrapText: true };
  const status = String(row.getCell(11).value);
  const color = { CONFIRMED: "FFE0F4EA", DECLINED: "FFFBE6E3", ESCALATED: "FFFFF0D1", NO_RESPONSE: "FFECEEED" }[status];
  if (color) row.getCell(11).fill = { type: "pattern", pattern: "solid", fgColor: { argb: color } };
  for (const k of [15, 16, 17]) row.getCell(k).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF7F3FA" } };
});
ws.autoFilter = { from: "A1", to: "Q101" };

// edge-case files
const ec = wb.addWorksheet("Edge-case files", { views: [{ state: "frozen", ySplit: 1 }] });
ec.columns = [["File", 44], ["What is wrong", 52], ["Expected result", 62], ["ACTUAL", 30]].map(([header, width]) => ({ header, width }));
const E = [
  ["edge-01-missing-invitations-sheet.xlsx", "The Invitations sheet is missing", "Rejected: MISSING_SHEET. Manager emailed. Nothing sent to creators"],
  ["edge-02-unknown-creator.xlsx", "INV-006 is for creator C999, who is not on the roster", "Rejected: UNKNOWN_CREATOR"],
  ["edge-03-creator-no-email.xlsx", "Creator C003 has no email", "Rejected: CREATOR_NO_EMAIL"],
  ["edge-04-invitation-no-manager-email.xlsx", "INV-004 has no manager email", "Rejected: NO_MANAGER_EMAIL"],
  ["edge-05-bad-fees.xlsx", "C002 max fee (9000) is below standard (12000); C004 standard fee is \"abc\"", "ACCEPTED: those two influencers are flagged Missing data and not emailed; the rest run"],
  ["edge-06-duplicate-ids.xlsx", "Creator C001 and invite INV-002 each appear twice", "Rejected: DUPLICATE_CREATOR and DUPLICATE_INVITE"],
  ["edge-07-missing-column.xlsx", "The Invitations sheet has no post_deadline column", "Rejected: MISSING_COLUMN"],
  ["edge-08-empty-sheets.xlsx", "Both sheets have headers but no rows", "Rejected: NO_CREATORS and NO_INVITATIONS"],
  ["edge-09-not-an-excel-file.xlsx", "Plain text renamed to .xlsx", "Rejected: NOT_XLSX. Site keeps running"],
  ["edge-10-replies-for-unknown-invite.xlsx", "Valid file; the Replies sheet has a reply for INV-777, which does not exist", "ACCEPTED, with warning REPLY_UNKNOWN_INVITE; that reply is ignored"],
  ["edge-11-several-problems-at-once.xlsx", "Bad creator email, missing manager email, unknown creator C404 (an unreadable deadline or missing campaign would only flag that influencer as Missing data)", "Rejected: all three problems listed together"],
  ["edge-12-replies-sheet-wrong-columns.xlsx", "Valid file; the Replies sheet has columns \"who\" and \"what\"", "ACCEPTED, with warning REPLIES_IGNORED"],
];
E.forEach((r) => ec.addRow([...r, ""]));
const eh = ec.getRow(1);
eh.font = { bold: true, color: { argb: "FFFFFFFF" } };
eh.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF5A1F8F" } };
ec.eachRow((row, n) => { if (n > 1) row.alignment = { vertical: "top", wrapText: true }; });

// how to read
const how = wb.addWorksheet("How to use");
how.columns = [{ width: 110 }];
[
  "1. Upload Glowleaf_Test_100_Complete.xlsx on the live page. It carries every creator reply on its Replies sheet, so the summary appears at once.",
  "2. Compare each invite's result with the Expected columns on the Test cases sheet. Type what the site showed into the ACTUAL columns; Pass? fills in.",
  "3. For fee, type the number, or - when there is no fee (declined, escalated, no response).",
  "4. Upload the edge-case files one by one. Each should be rejected with the codes shown, except edge-10 and edge-12, which are accepted with a warning.",
  "5. To see silent creators (reminder, then no response), use Try demo with Glowleaf_Test_100_NoReplies.xlsx and click Skip waiting.",
  "",
  "Results were checked with the keyword reader. With a Gemini key the same replies should land the same way, but that is not yet tested.",
  "Two choices the brief does not spell out: a creator asking for LESS than the standard fee is confirmed at their lower fee, and a reply after a deal closes never reopens it.",
].forEach((t) => how.addRow([t]));
how.eachRow((r) => (r.alignment = { wrapText: true, vertical: "top" }));

await wb.xlsx.writeFile("test-data/Glowleaf_Test_Cases_100.xlsx");
console.log("written", invites.length, "cases");
