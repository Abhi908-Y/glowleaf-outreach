import ExcelJS from "exceljs";
import { beforeAll, describe, expect, it } from "vitest";

beforeAll(() => {
  delete process.env.GEMINI_API_KEY; // keyword fallback
  delete process.env.DATABASE_URL; // in-memory store
});

async function xlsx(sheets: Record<string, (string | number)[][]>): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) wb.addWorksheet(name).addRows(rows);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
const CH = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"];
const IH = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];
const roster = (replies: string[][]) =>
  xlsx({
    Creators: [CH, ...[1, 2, 3, 4].map((n) => [`C${n}`, `Creator ${n}`, `c${n}@example.com`, "Skincare", 10000, 14000])],
    Invitations: [IH, ...[1, 2, 3, 4].map((n) => [`INV-00${n}`, `C${n}`, "Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-15", "manager@example.com"])],
    Replies: [["invite_id", "reply_text"], ...replies],
  });

describe("offer wording", () => {
  it("is generic, shows only the standard fee and does not invite a counter-offer", async () => {
    const { parseWorkbook } = await import("@/lib/parse");
    const { createRun, getView } = await import("@/lib/run");
    const run = await createRun(await parseWorkbook(await roster([])), { fileName: "x" });
    const v = (await getView(run.id))!;
    for (const m of v.mails.filter((x) => x.kind === "offer")) {
      const inv = v.invites.find((i) => i.inviteId === m.inviteId)!;
      expect(m.body).toContain("would love to work together");
      expect(m.body).toContain("please reply to this email");
      expect(m.body).not.toMatch(/different fee|just reply "Yes"/i);
      expect(m.body).toContain(`₹${inv.creator.standardFee.toLocaleString("en-IN")}`);
      expect(m.body).not.toContain(`₹${inv.creator.maxFee.toLocaleString("en-IN")}`);
    }
  });
});

describe("silent creators", () => {
  it("get one follow-up after 5 minutes, then NO_RESPONSE and nothing more", async () => {
    const { parseWorkbook } = await import("@/lib/parse");
    const { createRun, getView, sweepRun } = await import("@/lib/run");
    const { store } = await import("@/lib/store");
    const run = await createRun(await parseWorkbook(await roster([["INV-001", "Yes, happy to do it"]])), { fileName: "x" });
    // age the run by editing its stored times, as if the clock had moved
    const age = async (ms: number) => {
      const r = (await store().get<typeof run>(`run:${run.id}`))!;
      await store().put(`run:${run.id}`, { ...r, createdAt: r.createdAt - ms });
      for (const i of (await getView(run.id))!.invites) await store().put(`inv:${run.id}:${i.inviteId}`, { ...i, lastOutboundAt: i.lastOutboundAt - ms });
    };
    for (let k = 0; k < 2; k++) {
      await age(301_000); // 5 minutes per step: the follow-up, then the end of the wait
      await sweepRun(run.id);
    }
    const v = (await getView(run.id))!;
    expect(v.invites.map((i) => i.status)).toEqual(["CONFIRMED", "NO_RESPONSE", "NO_RESPONSE", "NO_RESPONSE"]);
    expect(v.mails.filter((m) => m.direction === "out" && m.inviteId === "INV-002").map((m) => m.kind)).toEqual(["offer", "reminder"]);
    expect(v.summary?.lines).toHaveLength(4);
  });
});

describe("results workbook", () => {
  it("lists onboarded creators with what they are paid, and the totals", async () => {
    const { parseWorkbook } = await import("@/lib/parse");
    const { createRun, getView } = await import("@/lib/run");
    const { outcomeWorkbook } = await import("@/lib/outcome");
    const replies = [["INV-001", "Yes please"], ["INV-002", "I'd do it for ₹13,000"], ["INV-002", "Yes, that works for me"], ["INV-003", "Not interested"], ["INV-004", "Can we do exclusivity?"]];
    const run = await createRun(await parseWorkbook(await roster(replies)), { fileName: "x" });
    const v = (await getView(run.id))!;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await outcomeWorkbook(v)) as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Summary", "Totals", "Onboarded creators", "Outbox", "By manager", "Escalations", "Missing data"]);
    expect(wb.getWorksheet("Onboarded creators")!.rowCount - 1).toBe(2);
    let found = false;
    wb.getWorksheet("Totals")!.eachRow((r) => { if (String(r.getCell(1).value).startsWith("Total agreed fees")) { found = true; expect(Number(r.getCell(2).value)).toBe(23000); } });
    expect(found).toBe(true);
  });
});

describe("saved campaigns", () => {
  it("each sheet becomes a numbered, named campaign, newest first", async () => {
    const { parseWorkbook } = await import("@/lib/parse");
    const { createRun, listCampaigns } = await import("@/lib/run");
    const a = await createRun(await parseWorkbook(await roster([["INV-001", "Yes"]])), { fileName: "a.xlsx", name: "  Winter Glow  " });
    const b = await createRun(await parseWorkbook(await roster([])), { fileName: "b.xlsx" }); // no name: falls back to the sheet's campaign
    expect(a.name).toBe("Winter Glow");
    expect(b.name).toBe("Glow Serum Launch");
    expect(b.number).toBe(a.number + 1);
    const list = await listCampaigns();
    const ia = list.findIndex((x) => x.run.id === a.id);
    const ib = list.findIndex((x) => x.run.id === b.id);
    expect(ib).toBeLessThan(ia);
    expect(list[ia].done).toBe(1);
    expect(list[ib].done).toBe(0);
  });
});

describe("Gmail", () => {
  // A fake Google: records the mail we send and serves one creator reply from the inbox.
  it("sends offers through Gmail and turns a creator's reply into a confirmed deal", async () => {
    process.env.MAIL_MODE = "live";
    process.env.GOOGLE_CLIENT_ID = "id";
    process.env.GOOGLE_CLIENT_SECRET = "secret";
    const realFetch = globalThis.fetch;
    const sent: { to: string; subject: string; threadId?: string; inReplyTo: string }[] = [];
    let reply: { threadId: string } | null = null;
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
      if (u.includes("oauth2.googleapis.com/token")) return json({ access_token: "tok", expires_in: 3600 });
      if (u.endsWith("/messages/send")) {
        const body = JSON.parse(String(init?.body));
        const raw = Buffer.from(body.raw, "base64url").toString();
        const header = (n: string) => raw.match(new RegExp(`^${n}: (.*)$`, "mi"))?.[1] ?? "";
        const subj = header("Subject"); // non-ASCII subjects (the rupee sign) travel as one encoded word, as a mail client would show them
        const enc = subj.match(/^=\?UTF-8\?B\?(.*)\?=$/);
        sent.push({ to: header("To"), subject: enc ? Buffer.from(enc[1], "base64").toString() : subj, threadId: body.threadId, inReplyTo: header("In-Reply-To") });
        return json({ id: `m${sent.length}`, threadId: `t${sent.length}` });
      }
      if (u.includes("format=metadata")) return json({ payload: { headers: [{ name: "Message-ID", value: `<${u.match(/messages\/([^?]+)/)![1]}@mail.gmail.com>` }] } });
      if (u.includes("/messages?q=")) return json(reply ? { messages: [{ id: "in1" }] } : {});
      if (u.includes("/messages/in1")) {
        const text = "Yes, count me in!";
        return json({
          threadId: reply!.threadId, internalDate: String(Date.now()),
          payload: { mimeType: "text/plain", headers: [{ name: "From", value: "Creator 1 <c1@example.com>" }, { name: "Subject", value: "Re: [INV-001] Collab" }], body: { data: Buffer.from(text).toString("base64url") } },
        });
      }
      throw new Error("unexpected fetch " + u);
    }) as typeof fetch;
    try {
      const { store } = await import("@/lib/store");
      await store().put("gmail:account", { email: "brand@gmail.com", refreshToken: "r", connectedAt: Date.now() });
      const { parseWorkbook } = await import("@/lib/parse");
      const { createRun, getView, pollInbox } = await import("@/lib/run");
      const run = await createRun(await parseWorkbook(await roster([])), { fileName: "x" });
      expect(sent.map((m) => m.to).sort()).toEqual(["c1@example.com", "c2@example.com", "c3@example.com", "c4@example.com"]);
      expect(sent.every((m) => /^\[INV-00\d\]/.test(m.subject))).toBe(true);
      expect((await getView(run.id))!.invites.every((i) => i.status === "OFFERED")).toBe(true);

      reply = { threadId: "t1" }; // the reply lands in the thread of the first offer
      await pollInbox();
      const inv = (await getView(run.id))!.invites[0];
      expect(inv.status).toBe("CONFIRMED");
      expect(inv.agreedFee).toBe(10000);
      expect(sent.at(-1)!.to).toBe("c1@example.com"); // the confirmation went back
      expect(sent.at(-1)!.subject).toMatch(/^\[INV-001\]/);
      // the confirmation is a reply inside the offer's own Gmail conversation: same thread, same subject, pointing at the offer
      expect(sent.at(-1)!.threadId).toBe("t1");
      expect(sent.at(-1)!.subject).toBe(sent[0].subject);
      expect(sent.at(-1)!.inReplyTo).toBe("<m1@mail.gmail.com>");
      expect(sent[0].threadId).toBeUndefined(); // the offer itself starts the conversation
    } finally {
      globalThis.fetch = realFetch;
      process.env.MAIL_MODE = "simulate";
    }
  });

  // A test script can reply as a creator from the connected mailbox itself. Our own mail sits in that inbox too.
  it("reads a reply sent from the connected mailbox itself, and ignores the mail Glowleaf sent", async () => {
    process.env.MAIL_MODE = "live";
    process.env.GOOGLE_CLIENT_ID = "id";
    process.env.GOOGLE_CLIENT_SECRET = "secret";
    const realFetch = globalThis.fetch;
    let marked = 0, sentCount = 0, query = "";
    const body = (t: string) => ({ data: Buffer.from(t).toString("base64url") });
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
      if (u.includes("oauth2.googleapis.com/token")) return json({ access_token: "tok", expires_in: 3600 });
      if (u.endsWith("/messages/send")) {
        const raw = Buffer.from(JSON.parse(String(init?.body)).raw, "base64url").toString();
        sentCount++;
        if (/^X-Glowleaf-Outbound: 1$/m.test(raw)) marked++;
        return json({ id: `s${sentCount}`, threadId: `th${sentCount}` });
      }
      if (u.includes("/messages?q=")) { query = decodeURIComponent(u); return json({ messages: [{ id: "own1" }, { id: "self2" }] }); }
      const hdr = (extra: { name: string; value: string }[], subject: string) => [{ name: "From", value: "Glowleaf <brand@gmail.com>" }, { name: "Subject", value: subject }, ...extra];
      if (u.includes("/messages/own1")) // an offer we sent, sitting in the same inbox
        return json({ threadId: "th9", internalDate: String(Date.now()), payload: { mimeType: "text/plain", headers: hdr([{ name: "X-Glowleaf-Outbound", value: "1" }], "[INV-001] Paid collaboration invite"), body: body("Hi, the standard fee is 10000. Reply yes to accept.") } });
      if (u.includes("/messages/self2")) // the script's reply, a new message from the same address
        return json({ threadId: "th10", internalDate: String(Date.now()), payload: { mimeType: "text/plain", headers: hdr([], "Re: [INV-002] Paid collaboration invite"), body: body("Yes, count me in!") } });
      throw new Error("unexpected fetch " + u);
    }) as typeof fetch;
    try {
      const { store } = await import("@/lib/store");
      await store().put("gmail:account", { email: "brand@gmail.com", refreshToken: "r", connectedAt: Date.now() });
      await store().put("gmail:lastpoll", null);
      const { parseWorkbook } = await import("@/lib/parse");
      const { createRun, getView, pollInbox } = await import("@/lib/run");
      const run = await createRun(await parseWorkbook(await roster([])), { fileName: "self" });
      expect(marked).toBe(sentCount); // every mail we send carries the marker

      await pollInbox();
      expect(query).not.toContain("-from:me");
      expect(query).toContain("in:spam"); // replies that Gmail filed under Spam are read too
      expect(query).toContain("includeSpamTrash=true");
      const inv = (await getView(run.id))!.invites;
      expect(inv[1].status).toBe("CONFIRMED"); // INV-002: answered from our own address
      expect(inv[1].agreedFee).toBe(10000);
      expect(inv[0].status).toBe("OFFERED"); // INV-001: our own offer is not read as a reply
    } finally {
      globalThis.fetch = realFetch;
      process.env.MAIL_MODE = "simulate";
    }
  });
});

describe("one summary per manager", () => {
  it("each manager gets only their own creators, as soon as those are all dealt with", async () => {
    const { parseWorkbook } = await import("@/lib/parse");
    const { createRun, handleReply, getView } = await import("@/lib/run");
    const mgr = ["a@x.com", "a@x.com", "b@x.com", "b@x.com", "c@x.com"];
    const book = await xlsx({
      Creators: [CH, ...mgr.map((_, i) => [`C${i + 1}`, `Creator ${i + 1}`, `c${i + 1}@example.com`, "Skincare", 10000, 14000])],
      Invitations: [IH, ...mgr.map((m, i) => [`INV-00${i + 1}`, `C${i + 1}`, "Glow", "1 Reel", "2026-12-31", m])],
    });
    const run = await createRun(await parseWorkbook(book), { fileName: "m.xlsx" });
    const summaries = async () => (await getView(run.id))!.mails.filter((m) => m.kind === "summary");

    await handleReply(run.id, "INV-001", "Yes, happy to do it", { via: "t" });
    expect(await summaries()).toHaveLength(0); // a@ still has INV-002 open
    await handleReply(run.id, "INV-002", "I'd do it for ₹13,000", { via: "t" });
    expect(await summaries()).toHaveLength(0); // agreed to 13000, but not a deal until they say yes to it
    await handleReply(run.id, "INV-002", "Yes, that works for me", { via: "t" });
    let s = await summaries();
    expect(s.map((m) => m.to)).toEqual(["a@x.com"]);
    expect(s[0].body.trim().split("\n")).toEqual(["INV-001 | CONFIRMED | 10000", "INV-002 | CONFIRMED | 13000"]);
    expect(s[0].subject).toBe("Creator outreach summary");

    await handleReply(run.id, "INV-003", "Not interested", { via: "t" });
    await handleReply(run.id, "INV-004", "Please don't email me again", { via: "t" });
    await handleReply(run.id, "INV-005", "Can we do exclusivity?", { via: "t" });
    s = await summaries();
    expect(s.map((m) => m.to).sort()).toEqual(["a@x.com", "b@x.com", "c@x.com"]); // one each, never twice
    expect(s.find((m) => m.to === "b@x.com")!.body.trim().split("\n")).toEqual(["INV-003 | DECLINED | -", "INV-004 | DECLINED | -"]);
    expect(s.find((m) => m.to === "c@x.com")!.body.trim()).toBe("INV-005 | ESCALATED | -");
    const v = (await getView(run.id))!;
    expect(v.summary?.lines).toHaveLength(5); // the whole sheet is recorded once everyone is done
    expect(v.managerSummaries).toHaveLength(3);
  });
});

describe("the wait", () => {
  it("waits 5 minutes, sends one follow-up to the silent, waits 5 more, then closes them", async () => {
    const { parseWorkbook } = await import("@/lib/parse");
    const { createRun, getView, handleReply, sweepRun } = await import("@/lib/run");
    const { store } = await import("@/lib/store");
    const run = await createRun(await parseWorkbook(await roster([])), { fileName: "wait.xlsx" });
    const age = async (ms: number) => {
      const r = (await store().get<typeof run>(`run:${run.id}`))!;
      await store().put(`run:${run.id}`, { ...r, createdAt: r.createdAt - ms });
      for (const i of (await getView(run.id))!.invites) await store().put(`inv:${run.id}:${i.inviteId}`, { ...i, lastOutboundAt: i.lastOutboundAt - ms });
    };
    const kinds = async (id: string) => (await getView(run.id))!.mails.filter((m) => m.direction === "out" && m.inviteId === id).map((m) => m.kind);

    await handleReply(run.id, "INV-001", "Yes, happy to do it", { via: "t" });
    await age(4 * 60_000); // four minutes in: still waiting, nobody chased
    await sweepRun(run.id);
    expect(await kinds("INV-002")).toEqual(["offer"]);

    await age(61_000); // past 5 minutes: one follow-up to everyone still silent
    await sweepRun(run.id);
    expect(await kinds("INV-002")).toEqual(["offer", "reminder"]);
    expect(await kinds("INV-001")).toEqual(["offer", "confirm"]); // the one who replied is not chased

    await age(5 * 60_000); // past 10 minutes: closed
    await sweepRun(run.id);
    const v = (await getView(run.id))!;
    expect(v.invites.map((i) => i.status)).toEqual(["CONFIRMED", "NO_RESPONSE", "NO_RESPONSE", "NO_RESPONSE"]);
    expect(await kinds("INV-002")).toEqual(["offer", "reminder"]); // exactly one follow-up
    expect(v.mails.filter((m) => m.kind === "summary")).toHaveLength(1);
  });
});
