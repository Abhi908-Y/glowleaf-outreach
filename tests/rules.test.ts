import { describe, expect, it } from "vitest";
import { extractAmounts, fallbackClassify, stripQuoted } from "@/lib/classify";
import { decideReply, decideSweep, summaryLine, type Classification } from "@/lib/rules";
import type { InviteState } from "@/lib/types";

const inv = (o: Partial<InviteState> = {}): InviteState => ({
  runId: "r", order: 1, inviteId: "INV-001",
  creator: { id: "C001", name: "Riya", email: "r@x.com", niche: "Skincare", standardFee: 10000, maxFee: 14000 },
  campaign: "Glow", deliverables: "1 Reel", postDeadline: "2026-12-15", managerEmail: "m@x.com",
  status: "OFFERED", agreedFee: null, counterSent: false, clarifySent: false, reminders: 0,
  doNotContact: false, escalationReason: null, lastEvent: "", lastOutboundAt: 0, updatedAt: 0, ...o,
});
const cls = (o: Partial<Classification>): Classification => ({
  intent: "UNCLEAR", fee: null, asksExclusivity: false, asksAdRights: false, otherTerms: "", optOut: false, source: "fallback", ...o,
});

describe("fee ladder", () => {
  it("accepts the standard fee", () => {
    const d = decideReply(inv(), cls({ intent: "ACCEPT" }));
    expect(d.patch).toMatchObject({ status: "CONFIRMED", agreedFee: 10000 });
  });
  it("agrees to an ask within the maximum", () => {
    expect(decideReply(inv(), cls({ intent: "COUNTER", fee: 13000 })).patch).toMatchObject({ status: "CONFIRMED", agreedFee: 13000 });
    expect(decideReply(inv(), cls({ intent: "COUNTER", fee: 14000 })).patch).toMatchObject({ agreedFee: 14000 });
  });
  it("counters once at the maximum, never above", () => {
    const d = decideReply(inv(), cls({ intent: "COUNTER", fee: 16000 }));
    expect(d.patch).toEqual({ counterSent: true });
    expect(d.actions).toEqual([{ type: "mail", kind: "counter", fee: 14000 }]);
  });
  it("confirms the maximum when they accept the counter", () => {
    const d = decideReply(inv({ counterSent: true }), cls({ intent: "ACCEPT" }));
    expect(d.patch).toMatchObject({ status: "CONFIRMED", agreedFee: 14000 });
  });
  it("says a polite no when they still want more", () => {
    const d = decideReply(inv({ counterSent: true }), cls({ intent: "COUNTER", fee: 20000 }));
    expect(d.patch).toMatchObject({ status: "DECLINED" });
    expect(d.actions).toEqual([{ type: "mail", kind: "polite_no" }]);
  });
});

describe("other rules", () => {
  it("escalates exclusivity without agreeing, even if they accept the fee", () => {
    const d = decideReply(inv(), cls({ intent: "ACCEPT", asksExclusivity: true }));
    expect(d.patch.status).toBe("ESCALATED");
    expect(d.actions.map((a) => a.type)).toEqual(["escalate", "mail"]);
  });
  it("escalates ad-rights and other unlisted terms", () => {
    expect(decideReply(inv(), cls({ asksAdRights: true })).patch.status).toBe("ESCALATED");
    expect(decideReply(inv(), cls({ intent: "ACCEPT", otherTerms: "free products" })).patch.status).toBe("ESCALATED");
  });
  it("asks once for clarity, then treats it as a no", () => {
    const first = decideReply(inv(), cls({}));
    expect(first.patch).toEqual({ clarifySent: true });
    const second = decideReply(inv({ clarifySent: true }), cls({}));
    expect(second.patch.status).toBe("DECLINED");
  });
  it("opt-out: DECLINED and no email at all", () => {
    const d = decideReply(inv(), cls({ optOut: true, intent: "ACCEPT" }));
    expect(d.patch).toMatchObject({ status: "DECLINED", doNotContact: true });
    expect(d.actions).toEqual([]);
  });
  it("never reopens a closed invitation", () => {
    const d = decideReply(inv({ status: "DECLINED" }), cls({ intent: "ACCEPT" }));
    expect(d.patch).toEqual({});
  });
});

describe("timers", () => {
  // gap 100 between follow-up and cut-off; 1000 grace if nobody replies at all; 5000 hard stop
  const t = { reminders: 1, reminderGapMs: 100, cutoffGapMs: 100, noReplyGraceMs: 1000, hardMs: 5000 };
  it("counts silence from the first reply, not from the upload", () => {
    // offers left at 0; the first reply only arrives at 2000. Nobody is chased before that.
    expect(decideSweep(inv(), 1500, 0, t, 2000)).toBeNull();
    expect(decideSweep(inv(), 2050, 0, t, 2000)).toBeNull();
    const r = decideSweep(inv(), 2100, 0, t, 2000)!;
    expect(r.patch).toEqual({ reminders: 1 });
    expect(r.actions).toEqual([{ type: "mail", kind: "reminder" }]);
  });
  it("one follow-up, then no response, and nothing is sent when we give up", () => {
    expect(decideSweep(inv({ reminders: 1, lastOutboundAt: 2100 }), 2150, 0, t, 2000)).toBeNull();
    const closed = decideSweep(inv({ reminders: 1, lastOutboundAt: 2100 }), 2200, 0, t, 2000)!;
    expect(closed.patch.status).toBe("NO_RESPONSE");
    expect(closed.actions).toEqual([]);
  });
  it("a creator we just wrote to (counter, question) gets a full gap to answer", () => {
    expect(decideSweep(inv({ lastOutboundAt: 2090 }), 2150, 0, t, 2000)).toBeNull();
    expect(decideSweep(inv({ lastOutboundAt: 2090 }), 2200, 0, t, 2000)!.patch).toEqual({ reminders: 1 });
  });
  it("if nobody replies at all, the follow-up goes out after the grace period", () => {
    expect(decideSweep(inv(), 900, 0, t, null)).toBeNull();
    expect(decideSweep(inv(), 1000, 0, t, null)!.patch).toEqual({ reminders: 1 });
  });
  it("two follow-ups when configured that way", () => {
    const two = { ...t, reminders: 2 };
    expect(decideSweep(inv({ reminders: 1, lastOutboundAt: 2100 }), 2200, 0, two, 2000)!.patch).toEqual({ reminders: 2 });
  });
  it("hard deadline closes everything open", () => {
    expect(decideSweep(inv(), 5001, 0, t, null)!.patch.status).toBe("NO_RESPONSE");
  });
});

describe("reading replies", () => {
  it("extracts amounts and ignores years and small numbers", () => {
    expect(extractAmounts("I'd do 1 reel for ₹13,000 by 15 Dec 2026")).toEqual([13000]);
    expect(extractAmounts("13k works, or 1.3 lakh")).toEqual([13000, 130000]);
  });
  it("ignores the quoted original email", () => {
    const t = "Yes, deal!\n\nOn Mon, 1 Dec 2026, Glowleaf <a@b.com>\nwrote:\n> Fee: ₹10,000";
    expect(stripQuoted(t)).toBe("Yes, deal!");
  });
  it("fallback classifier", () => {
    expect(fallbackClassify("Happy to do it, count me in").intent).toBe("ACCEPT");
    expect(fallbackClassify("I charge ₹16,000").fee).toBe(16000);
    expect(fallbackClassify("Please don't email me again").optOut).toBe(true);
    expect(fallbackClassify("Can I get exclusivity?").asksExclusivity).toBe(true);
    expect(fallbackClassify("not interested, thanks").intent).toBe("DECLINE");
    expect(fallbackClassify("hmm let me think").intent).toBe("UNCLEAR");
  });
  it("summary line format", () => {
    expect(summaryLine({ inviteId: "INV-001", status: "CONFIRMED", agreedFee: 12000 })).toBe("INV-001 | CONFIRMED | 12000");
    expect(summaryLine({ inviteId: "INV-002", status: "DECLINED", agreedFee: null })).toBe("INV-002 | DECLINED | -");
  });
});

describe("amounts in words", () => {
  it("reads thousand and lakh written out, and still ignores small numbers", () => {
    expect(extractAmounts("Rs thirteen thousand works for me")).toEqual([13000]);
    expect(extractAmounts("Two lakh is my floor")).toEqual([200000]);
    expect(extractAmounts("I'd say twenty five thousand")).toEqual([25000]);
    expect(extractAmounts("I need one reel and two stories")).toEqual([]);
  });
});
