// Runs the generated sheets in test-data/ (see scripts/make-test-data.mjs) through the real pipeline.
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

beforeAll(() => {
  delete process.env.GEMINI_API_KEY; // keyword reader, so results are deterministic
  delete process.env.DATABASE_URL;
});

const file = (n: string) => readFileSync(`test-data/${n}`);
const expected = readFileSync("test-data/expected_results.csv", "utf8").trim().split("\n").slice(1).map((l) => {
  const c = l.split(",");
  return { id: c[0], scenario: c[5], status: c[6], fee: c[7] };
});

describe("100-creator file", () => {
  it("every invitation ends exactly as expected", async () => {
    const { parseWorkbook } = await import("@/lib/parse");
    const { createRun, getView } = await import("@/lib/run");
    const p = await parseWorkbook(file("Glowleaf_Test_100_Complete.xlsx"));
    expect(p.errors).toEqual([]);
    expect(p.invitations).toHaveLength(100);
    expect(p.replies.length).toBeGreaterThan(100);

    const run = await createRun(p, { fileName: "complete" });
    const v = (await getView(run.id))!;
    const got = (v.summary?.lines ?? []).map((l) => l.split(" | "));
    const mismatches = expected
      .map((e, i) => ({ e, g: got[i] }))
      .filter(({ e, g }) => !g || g[0] !== e.id || g[1] !== e.status || g[2] !== (e.fee || "-"))
      .map(({ e, g }) => `${e.id} [${e.scenario}] expected ${e.status} ${e.fee || "-"}, got ${g?.slice(1).join(" ")}`);
    expect(mismatches).toEqual([]);

    // hard guarantees, whatever the replies said
    for (const i of v.invites) if (i.status === "CONFIRMED") expect(i.agreedFee!).toBeLessThanOrEqual(i.creator.maxFee);
    const out = v.mails.filter((m) => m.direction === "out");
    expect(out.filter((m) => m.kind === "summary").length).toBe(2); // two distinct manager addresses, one email each
    for (const i of v.invites.filter((x) => x.doNotContact)) expect(out.filter((m) => m.inviteId === i.inviteId)).toHaveLength(1); // offer only
    for (const m of out.filter((m) => m.kind === "offer")) {
      const inv = v.invites.find((i) => i.inviteId === m.inviteId)!;
      if (inv.creator.maxFee !== inv.creator.standardFee) expect(m.body).not.toContain(`₹${inv.creator.maxFee.toLocaleString("en-IN")}`);
    }
  });

  it("without replies every creator is waiting and nothing is finalised", async () => {
    const { parseWorkbook } = await import("@/lib/parse");
    const { createRun, getView } = await import("@/lib/run");
    const run = await createRun(await parseWorkbook(file("Glowleaf_Test_100_NoReplies.xlsx")), { fileName: "noreplies" });
    const v = (await getView(run.id))!;
    expect(v.invites.every((i) => i.status === "OFFERED")).toBe(true);
    expect(v.summary).toBeNull();
    expect(v.mails.filter((m) => m.kind === "offer")).toHaveLength(100);
  });
});

describe("edge-case files", () => {
  const cases: [string, string[]][] = [
    ["edge-01-missing-invitations-sheet.xlsx", ["MISSING_SHEET"]],
    ["edge-02-unknown-creator.xlsx", ["UNKNOWN_CREATOR"]],
    ["edge-03-creator-no-email.xlsx", ["CREATOR_NO_EMAIL"]],
    ["edge-04-invitation-no-manager-email.xlsx", ["NO_MANAGER_EMAIL"]],
    ["edge-06-duplicate-ids.xlsx", ["DUPLICATE_CREATOR", "DUPLICATE_INVITE"]],
    ["edge-07-missing-column.xlsx", ["MISSING_COLUMN"]],
    ["edge-08-empty-sheets.xlsx", ["NO_CREATORS", "NO_INVITATIONS"]],
    ["edge-09-not-an-excel-file.xlsx", ["NOT_XLSX"]],
    ["edge-11-several-problems-at-once.xlsx", ["CREATOR_BAD_EMAIL", "NO_MANAGER_EMAIL", "UNKNOWN_CREATOR"]],
  ];
  for (const [name, codes] of cases) {
    it(`${name} is rejected with ${codes.join(", ")}`, async () => {
      const { parseWorkbook } = await import("@/lib/parse");
      const p = await parseWorkbook(file(name));
      expect(p.ok).toBe(false);
      expect(p.errors.map((e) => e.code)).toEqual(expect.arrayContaining(codes));
    });
  }
  it("a reply for an unknown invite only warns", async () => {
    const { parseWorkbook } = await import("@/lib/parse");
    const p = await parseWorkbook(file("edge-10-replies-for-unknown-invite.xlsx"));
    expect(p.ok).toBe(true);
    expect(p.warnings.map((w) => w.code)).toContain("REPLY_UNKNOWN_INVITE");
    expect(p.replies).toHaveLength(1);
  });
  it("a Replies sheet with the wrong columns is ignored with a warning", async () => {
    const { parseWorkbook } = await import("@/lib/parse");
    const p = await parseWorkbook(file("edge-12-replies-sheet-wrong-columns.xlsx"));
    expect(p.ok).toBe(true);
    expect(p.warnings.map((w) => w.code)).toContain("REPLIES_IGNORED");
  });
});

describe("plain 100-influencer input sheet", () => {
  it("has the template shape only and is accepted", async () => {
    const { parseWorkbook } = await import("@/lib/parse");
    const buf = file("Glowleaf_Input_100_Influencers.xlsx");
    const p = await parseWorkbook(buf);
    expect(p.errors).toEqual([]);
    expect(p.invitations).toHaveLength(100);
    expect(p.creators).toHaveLength(100);
    expect(p.replies).toHaveLength(0);
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Creators", "Invitations"]);
    expect(wb.getWorksheet("Creators")!.getRow(1).values).toEqual([undefined, "creator_id", "name", "email", "niche", "standard_fee", "max_fee"]);
    expect(wb.getWorksheet("Invitations")!.getRow(1).values).toEqual([undefined, "invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"]);
  });
});

describe("missing information", () => {
  it("a missing fee or maximum does not stop the file: that influencer is flagged as missing data", async () => {
    const { parseWorkbook } = await import("@/lib/parse");
    const p = await parseWorkbook(file("edge-14-missing-fee-and-maximum.xlsx"));
    expect(p.ok).toBe(true);
    expect(p.invitations.filter((i) => i.missing?.length).map((i) => [i.inviteId, i.missing])).toEqual([["INV-001", ["standard fee"]], ["INV-003", ["maximum fee"]]]);
  });
  it("a maximum below the standard fee, or an unreadable fee, is flagged too", async () => {
    const { parseWorkbook } = await import("@/lib/parse");
    const p = await parseWorkbook(file("edge-05-bad-fees.xlsx"));
    expect(p.ok).toBe(true);
    expect(p.invitations.filter((i) => i.missing?.length).map((i) => i.inviteId)).toEqual(["INV-002", "INV-004"]);
  });
  it("missing data is never emailed, shows in the run and in the manager summary", async () => {
    const { parseWorkbook } = await import("@/lib/parse");
    const { createRun, getView, handleReply } = await import("@/lib/run");
    const p = await parseWorkbook(file("edge-15-missing-data-per-influencer.xlsx"));
    expect(p.ok).toBe(true);
    expect(p.warnings.filter((w) => w.code === "INVITE_MISSING_DATA")).toHaveLength(4);
    const run = await createRun(p, { fileName: "x", warnings: p.warnings });
    let v = (await getView(run.id))!;
    const by = Object.fromEntries(v.invites.map((i) => [i.inviteId, i]));
    expect(["INV-001", "INV-002", "INV-003", "INV-004"].map((k) => by[k].status)).toEqual(Array(4).fill("MISSING_DATA"));
    expect(by["INV-003"].missing).toEqual(["campaign name"]);
    expect(by["INV-004"].missing).toEqual(["deliverables"]);
    expect(by["INV-005"].status).toBe("OFFERED");
    // only the complete invitation was emailed
    expect(v.mails.filter((m) => m.kind === "offer").map((m) => m.inviteId)).toEqual(["INV-005"]);
    expect(v.summary).toBeNull();
    await handleReply(run.id, "INV-005", "Yes, happy to do it at the offered fee.", { via: "test", ai: false });
    v = (await getView(run.id))!;
    expect(v.summary).not.toBeNull();
    const mail = v.mails.find((m) => m.kind === "summary")!;
    // the summary is exactly the brief's format: four statuses, one line per invitation, nothing else
    expect(mail.body.trim().split("\n")).toEqual(["INV-001 | ESCALATED | -", "INV-002 | ESCALATED | -", "INV-003 | ESCALATED | -", "INV-004 | ESCALATED | -", "INV-005 | CONFIRMED | 10000"]);
    // each incomplete row is handed to the manager in its own ESCALATION email, and the creator hears nothing
    const esc = v.mails.filter((m) => m.kind === "escalation");
    expect(esc.map((m) => m.subject)).toEqual(["ESCALATION [INV-001]", "ESCALATION [INV-002]", "ESCALATION [INV-003]", "ESCALATION [INV-004]"]);
    expect(esc[2].body).toContain("campaign name");
  });
  it("a missing niche or name only warns, and the emails still read properly", async () => {
    const { parseWorkbook } = await import("@/lib/parse");
    const { createRun, getView } = await import("@/lib/run");
    const p = await parseWorkbook(file("edge-13-missing-niche-and-name.xlsx"));
    expect(p.ok).toBe(true);
    expect(p.warnings.map((w) => w.code).sort()).toEqual(["CREATOR_NO_NAME", "CREATOR_NO_NICHE"]);
    const run = await createRun(p, { fileName: "x", warnings: p.warnings });
    const v = (await getView(run.id))!;
    expect(v.run.warnings).toHaveLength(2);
    const offers = v.mails.filter((m) => m.kind === "offer");
    expect(offers).toHaveLength(5);
    for (const m of offers) expect(m.body).not.toMatch(/  /); // no gaps where the niche or name would be
    expect(offers.find((m) => m.inviteId === "INV-004")!.body).toContain("Hi there,");
    expect(offers.find((m) => m.inviteId === "INV-002")!.body).toContain("We love your content");
  });
});
