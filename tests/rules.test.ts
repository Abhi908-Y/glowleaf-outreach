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
  it("agrees to an ask within the maximum, but it is not a deal until they say yes to it", () => {
    const d = decideReply(inv(), cls({ intent: "COUNTER", fee: 13000 }));
    expect(d.patch).toEqual({ pendingFee: 13000 }); // not CONFIRMED yet
    expect(d.actions).toEqual([{ type: "mail", kind: "agree", fee: 13000 }]);
    // their yes is a yes to the fee on the table, which is now 13000
    expect(decideReply(inv({ pendingFee: 13000 }), cls({ intent: "ACCEPT" })).patch).toMatchObject({ status: "CONFIRMED", agreedFee: 13000 });
  });
  it("a clear yes to a specific fee within the maximum is a deal at once", () => {
    expect(decideReply(inv(), cls({ intent: "COUNTER", fee: 13000, commits: true })).patch).toMatchObject({ status: "CONFIRMED", agreedFee: 13000 });
    expect(decideReply(inv(), cls({ intent: "COUNTER", fee: 14000, commits: true })).patch).toMatchObject({ agreedFee: 14000 });
  });
  it("a creator asking for exclusivity or ad rights that the invitation already covers is not escalated", () => {
    expect(decideReply(inv(), cls({ intent: "ACCEPT", asksExclusivity: true })).patch).toMatchObject({ status: "ESCALATED" });
    expect(decideReply(inv({ deliverables: "1 Reel, 30-day exclusivity" }), cls({ intent: "ACCEPT", asksExclusivity: true })).patch).toMatchObject({ status: "CONFIRMED" });
    expect(decideReply(inv({ deliverables: "1 Reel, reuse in paid ads" }), cls({ intent: "ACCEPT", asksAdRights: true })).patch).toMatchObject({ status: "CONFIRMED" });
  });
  it("counters once at the maximum, never above", () => {
    const d = decideReply(inv(), cls({ intent: "COUNTER", fee: 16000 }));
    expect(d.patch).toEqual({ counterSent: true, pendingFee: null });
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
  // 10000 window from the upload at 0: wait 5000 for replies, one follow-up, wait 5000 more, then close; 100 minimum silence after we write
  const t = { reminders: 1, reminderGapMs: 100, windowMs: 10000, hardMs: 60000 };
  it("nobody is chased or closed in the first half", () => {
    expect(decideSweep(inv(), 4900, 0, t)).toBeNull();
  });
  it("one follow-up after the first half, then everyone still silent is closed at the end", () => {
    const r = decideSweep(inv(), 5000, 0, t)!;
    expect(r.patch).toEqual({ reminders: 1 });
    expect(r.actions).toEqual([{ type: "mail", kind: "reminder" }]);
    expect(decideSweep(inv({ reminders: 1, lastOutboundAt: 5000 }), 9900, 0, t)).toBeNull(); // only one follow-up
    const closed = decideSweep(inv({ reminders: 1, lastOutboundAt: 5000 }), 10000, 0, t)!;
    expect(closed.patch.status).toBe("NO_RESPONSE");
    expect(closed.actions).toEqual([]); // nothing is sent when we give up
  });
  it("a creator we just wrote to (counter, question) is not chased straight away", () => {
    expect(decideSweep(inv({ lastOutboundAt: 4950 }), 5000, 0, t)).toBeNull();
    expect(decideSweep(inv({ lastOutboundAt: 4950 }), 5050, 0, t)!.patch).toEqual({ reminders: 1 });
  });
  it("a creator we countered gets longer after our last email, but never past the hard limit", () => {
    const tn = { ...t, negotiationMs: 20000 };
    const countered = inv({ counterSent: true, reminders: 1, lastOutboundAt: 9000 });
    expect(decideSweep(countered, 10000, 0, tn)).toBeNull(); // the window is over, but we only just wrote to them
    expect(decideSweep(countered, 28999, 0, tn)).toBeNull();
    expect(decideSweep(countered, 29000, 0, tn)!.patch.status).toBe("NO_RESPONSE");
    expect(decideSweep(inv({ counterSent: true, reminders: 1, lastOutboundAt: 55000 }), 60000, 0, tn)!.patch.status).toBe("NO_RESPONSE"); // hard limit
    expect(decideSweep(inv({ reminders: 1, lastOutboundAt: 9000 }), 10000, 0, tn)!.patch.status).toBe("NO_RESPONSE"); // never replied: still closed at the window
  });
  it("the hard limit closes everything even if the window is longer", () => {
    expect(decideSweep(inv(), 60000, 0, { ...t, windowMs: 999999 })!.patch.status).toBe("NO_RESPONSE");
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
