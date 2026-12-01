import ExcelJS from "exceljs";
import type { Creator, Invitation, Issue } from "./types";

export interface Parsed {
  ok: boolean;
  errors: Issue[];
  warnings: Issue[];
  creators: Creator[];
  invitations: Invitation[];
  replies: { inviteId: string; text: string }[]; // optional third sheet "Replies"
  managerEmails: string[]; // every valid manager address seen, even if the file is rejected
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const norm = (s: string) => s.trim().toLowerCase().replace(/[\s-]+/g, "_");

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    const o = v as unknown as Record<string, unknown>;
    if (Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((r) => r.text).join("").trim();
    if ("result" in o) return cellText(o.result as ExcelJS.CellValue);
    if ("text" in o) return String(o.text ?? "").trim();
    if ("hyperlink" in o) return String(o.hyperlink ?? "").replace(/^mailto:/i, "").trim();
    return "";
  }
  return String(v).trim();
}

const toFee = (s: string): number | null => {
  const n = Number(s.replace(/[^\d.]/g, ""));
  return s.trim() && Number.isFinite(n) && n > 0 ? n : null;
};

function readSheet(ws: ExcelJS.Worksheet): { headers: Record<string, number>; rows: { n: number; v: Record<string, string> }[] } {
  const headers: Record<string, number> = {};
  ws.getRow(1).eachCell((c, col) => {
    const h = norm(cellText(c.value));
    if (h) headers[h] = col;
  });
  const rows: { n: number; v: Record<string, string> }[] = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const v: Record<string, string> = {};
    let any = false;
    for (const [h, col] of Object.entries(headers)) {
      v[h] = cellText(row.getCell(col).value);
      if (v[h]) any = true;
    }
    if (any) rows.push({ n: r, v });
  }
  return { headers, rows };
}

export async function parseWorkbook(buf: Buffer | ArrayBuffer): Promise<Parsed> {
  const out: Parsed = { ok: false, errors: [], warnings: [], creators: [], invitations: [], replies: [], managerEmails: [] };
  const err = (code: string, message: string, sheet?: string, row?: number) => out.errors.push({ code, message, sheet, row });

  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as ArrayBuffer);
  } catch {
    err("NOT_XLSX", "The file could not be read as an Excel (.xlsx) workbook.");
    return out;
  }

  const find = (name: string) => wb.worksheets.find((w) => norm(w.name) === name);
  const cSheet = find("creators");
  const iSheet = find("invitations");
  if (!cSheet) err("MISSING_SHEET", 'The sheet "Creators" is missing.');
  if (!iSheet) err("MISSING_SHEET", 'The sheet "Invitations" is missing.');
  if (!cSheet || !iSheet) return out;

  const cData = readSheet(cSheet);
  const iData = readSheet(iSheet);
  const need = (data: ReturnType<typeof readSheet>, cols: string[], sheet: string) => {
    const missing = cols.filter((c) => !(c in data.headers));
    if (missing.length) err("MISSING_COLUMN", `Sheet "${sheet}" is missing column(s): ${missing.join(", ")}.`, sheet);
    return !missing.length;
  };
  const cOk = need(cData, ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"], "Creators");
  const iOk = need(iData, ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"], "Invitations");
  if (!cOk || !iOk) return out;
  if (!cData.rows.length) err("NO_CREATORS", 'The "Creators" sheet has no rows.', "Creators");
  if (!iData.rows.length) err("NO_INVITATIONS", 'The "Invitations" sheet has no rows.', "Invitations");

  // Creators (kept raw first; fields are validated only for creators that are invited)
  const raw = new Map<string, { n: number; v: Record<string, string> }>();
  for (const r of cData.rows) {
    const id = r.v.creator_id;
    if (!id) { err("CREATOR_NO_ID", "A creator row has no creator_id.", "Creators", r.n); continue; }
    if (raw.has(id)) { err("DUPLICATE_CREATOR", `Creator ${id} appears more than once.`, "Creators", r.n); continue; }
    raw.set(id, r);
  }

  const seenInvites = new Set<string>();
  const checkedCreators = new Set<string>();
  const feeGaps = new Map<string, string[]>();
  const managerSeen = new Set<string>();
  for (const r of iData.rows) {
    const { invite_id: inviteId, creator_id: creatorId, campaign, deliverables, post_deadline: dl, manager_email: mgr } = r.v;
    const at = (code: string, msg: string) => err(code, msg, "Invitations", r.n);
    if (EMAIL.test(mgr)) managerSeen.add(mgr);
    if (!inviteId) { at("INVITE_NO_ID", "An invitation has no invite_id."); continue; }
    if (seenInvites.has(inviteId)) at("DUPLICATE_INVITE", `Invite ${inviteId} appears more than once.`);
    seenInvites.add(inviteId);
    if (!mgr) at("NO_MANAGER_EMAIL", `Invitation ${inviteId} has no manager email.`);
    else if (!EMAIL.test(mgr)) at("BAD_MANAGER_EMAIL", `Invitation ${inviteId} has an invalid manager email "${mgr}".`);
    // Gaps in the campaign details or the fees do not stop the file: that one influencer is not emailed and is listed as "Missing data".
    const missing: string[] = [];
    if (!campaign) missing.push("campaign name");
    if (!deliverables) missing.push("deliverables");
    let deadline = dl;
    if (!dl) missing.push("posting deadline");
    else if (!/^\d{4}-\d{2}-\d{2}/.test(dl)) {
      const t = Date.parse(dl);
      if (Number.isNaN(t)) missing.push("posting deadline (unreadable)");
      else deadline = new Date(t).toISOString().slice(0, 10);
    }

    const c = raw.get(creatorId);
    if (!creatorId) { at("INVITE_NO_CREATOR", `Invitation ${inviteId} has no creator_id.`); continue; }
    if (!c) { at("UNKNOWN_CREATOR", `Invitation ${inviteId} is for creator ${creatorId}, who is not on the Creators sheet.`); continue; }

    if (!checkedCreators.has(creatorId)) {
      checkedCreators.add(creatorId);
      const cerr = (code: string, msg: string) => err(code, msg, "Creators", c.n);
      const email = c.v.email;
      const std = toFee(c.v.standard_fee);
      const max = toFee(c.v.max_fee);
      // Name and niche only personalise the wording, so a gap is a warning, not a reason to stop the whole file.
      const warn = (code: string, message: string) => out.warnings.push({ code, message, sheet: "Creators", row: c.n });
      if (!c.v.name) warn("CREATOR_NO_NAME", `Creator ${creatorId} has no name, so their email will open with "Hi there".`);
      if (!c.v.niche) warn("CREATOR_NO_NICHE", `Creator ${creatorId} has no niche, so their offer will not mention a content area.`);
      if (!email) cerr("CREATOR_NO_EMAIL", `Creator ${creatorId} (${c.v.name || "unnamed"}) has no email, so they cannot be reached.`);
      else if (!EMAIL.test(email)) cerr("CREATOR_BAD_EMAIL", `Creator ${creatorId} has an invalid email "${email}".`);
      const gaps: string[] = [];
      if (std === null) gaps.push("standard fee");
      if (max === null) gaps.push("maximum fee");
      if (std !== null && max !== null && max < std) gaps.push("valid maximum fee (it is below the standard fee)");
      feeGaps.set(creatorId, gaps);
      if (email && EMAIL.test(email)) {
        out.creators.push({ id: creatorId, name: c.v.name || creatorId, email, niche: c.v.niche, standardFee: std ?? 0, maxFee: max ?? 0 });
      }
    }
    missing.push(...(feeGaps.get(creatorId) ?? []));
    if (missing.length) {
      out.warnings.push({ code: "INVITE_MISSING_DATA", message: `Invitation ${inviteId} is missing ${missing.join(", ")}, so ${c.v.name || creatorId} was not emailed and is listed under Missing data.`, sheet: "Invitations", row: r.n });
    }
    out.invitations.push({ inviteId, creatorId, campaign, deliverables, postDeadline: deadline, managerEmail: mgr, ...(missing.length ? { missing } : {}) });
  }
  out.managerEmails = [...managerSeen];

  // Optional "Replies" sheet: lets one upload run a whole negotiation (used for scripted tests)
  const rSheet = find("replies");
  if (rSheet) {
    const rData = readSheet(rSheet);
    const col = (names: string[]) => names.find((n) => n in rData.headers);
    const idCol = col(["invite_id"]);
    const txtCol = col(["reply_text", "reply", "text", "message"]);
    if (!idCol || !txtCol) {
      out.warnings.push({ code: "REPLIES_IGNORED", message: 'The "Replies" sheet needs columns invite_id and reply_text, so it was ignored.', sheet: "Replies" });
    } else {
      for (const r of rData.rows) {
        if (!seenInvites.has(r.v[idCol])) {
          out.warnings.push({ code: "REPLY_UNKNOWN_INVITE", message: `A reply refers to ${r.v[idCol] || "a blank invite_id"}, which is not in this file. It was ignored.`, sheet: "Replies", row: r.n });
          continue;
        }
        if (r.v[txtCol]) out.replies.push({ inviteId: r.v[idCol], text: r.v[txtCol] });
      }
    }
  }

  out.ok = out.errors.length === 0;
  return out;
}
