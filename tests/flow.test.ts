import ExcelJS from "exceljs";
import { beforeAll, describe, expect, it } from "vitest";

beforeAll(() => {
  delete process.env.GEMINI_API_KEY; // keyword fallback
  delete process.env.DATABASE_URL; // in-memory store
});

type Sheets = Record<string, (string | number)[][]>;
async function xlsx(sheets: Sheets): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) wb.addWorksheet(name).addRows(rows);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
const CH = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"];
const IH = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];
const creator = (n: number, extra: Partial<Record<number, string | number>> = {}) => {
  const r: (string | number)[] = [`C${n}`, `Creator ${n}`, `c${n}@example.com`, "Skincare", 10000, 14000];
  for (const [i, v] of Object.entries(extra)) r[+i] = v as string | number;
  return r;
};
const invite = (n: number, c = n, mgr = "manager@example.com") => [`INV-00${n}`, `C${c}`, "Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-15", mgr];

describe("validation", () => {
  it("rejects a missing sheet", async () => {
    const { parseWorkbook } = await import("@/lib/parse");
    const p = await parseWorkbook(await xlsx({ Creators: [CH, creator(1)] }));
    expect(p.ok).toBe(false);
    expect(p.errors[0].code).toBe("MISSING_SHEET");
  });
  it("flags unknown creator, no creator email, no manager email", async () => {
    const { parseWorkbook } = await import("@/lib/parse");
    const p = await parseWorkbook(
      await xlsx({
        Creators: [CH, creator(1, { 2: "" }), creator(2)],
        Invitations: [IH, invite(1), invite(2, 2, ""), invite(3, 9)],
      }),
    );
    const codes = p.errors.map((e) => e.code);
    expect(p.ok).toBe(false);
    expect(codes).toEqual(expect.arrayContaining(["CREATOR_NO_EMAIL", "NO_MANAGER_EMAIL", "UNKNOWN_CREATOR"]));
  });
  it("rejects garbage that is not an xlsx", async () => {
    const { parseWorkbook } = await import("@/lib/parse");
    expect((await parseWorkbook(Buffer.from("hello"))).errors[0].code).toBe("NOT_XLSX");
  });
});

describe("a live-mode run driven by a Replies sheet", () => {
  it("negotiates every case and sends one summary", async () => {
    const { parseWorkbook } = await import("@/lib/parse");
    const { createRun, getView } = await import("@/lib/run");
    const p = await parseWorkbook(
      await xlsx({
        Creators: [CH, creator(1), creator(2), creator(3), creator(4), creator(5)],
        Invitations: [IH, invite(1), invite(2), invite(3), invite(4), invite(5)],
        Replies: [
          ["invite_id", "reply_text"],
          ["INV-001", "Sounds great, happy to do it!"],
          ["INV-002", "I'd do it for ₹13,000"],
          ["INV-002", "Yes, that works for me"],
          ["INV-003", "My rate is ₹20,000"],
          ["INV-003", "Okay, ₹14,000 works"],
          ["INV-004", "Could you also reuse my reel in your paid ads?"],
          ["INV-005", "Please don't email me again"],
        ],
      }),
    );
    expect(p.ok).toBe(true);
    const run = await createRun(p, { fileName: "t.xlsx" });
    const v = (await getView(run.id))!;
    expect(v.summary?.lines).toEqual([
      "INV-001 | CONFIRMED | 10000",
      "INV-002 | CONFIRMED | 13000",
      "INV-003 | CONFIRMED | 14000",
      "INV-004 | ESCALATED | -",
      "INV-005 | DECLINED | -",
    ]);
    const out = v.mails.filter((m) => m.direction === "out");
    // the maximum fee is never in the first offer
    expect(out.filter((m) => m.kind === "offer").every((m) => !m.body.includes("14,000"))).toBe(true);
    // every creator email starts with the invite ID; the two manager emails use the required subjects
    expect(out.filter((m) => m.inviteId && m.kind !== "escalation").every((m) => m.subject.startsWith(`[${m.inviteId}]`))).toBe(true);
    expect(out.filter((m) => m.kind === "escalation").map((m) => m.subject)).toEqual(["ESCALATION [INV-004]"]);
    expect(out.filter((m) => m.kind === "summary")).toHaveLength(1);
    expect(out.find((m) => m.kind === "summary")!.subject).toBe("Creator outreach summary");
    // opted-out creator got the offer and nothing else
    expect(out.filter((m) => m.inviteId === "INV-005")).toHaveLength(1);
  });
});

