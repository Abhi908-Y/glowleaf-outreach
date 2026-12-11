// Pure decision logic. No I/O, no AI: every fee and every send is decided here.
import { isFinal, type InviteState, type MailKind, type Status, type Timers } from "./types";

export interface Classification {
  intent: "ACCEPT" | "COUNTER" | "DECLINE" | "UNCLEAR";
  fee: number | null; // the fee the creator names, if any
  asksExclusivity: boolean;
  asksAdRights: boolean;
  otherTerms: string; // any other term they want that the brief does not cover
  optOut: boolean;
  commits?: boolean; // with a named fee: the creator clearly says yes to it ("yes, 12000 works"), not asking or proposing it
  source: "gemini" | "fallback";
}

export type Action =
  | { type: "mail"; kind: MailKind; fee?: number }
  | { type: "escalate"; reason: string };

export interface Decision {
  patch: Partial<InviteState>;
  actions: Action[];
  event: string;
}

// The offer currently on the table: a fee we agreed to after their ask, else the maximum once we have countered, else the standard fee.
export const offerOnTable = (inv: InviteState) =>
  inv.pendingFee ?? (inv.counterSent ? inv.creator.maxFee : inv.creator.standardFee);

// "If the brief doesn't mention it": exclusivity or ad reuse the invitation itself already covers is not escalated.
const BRIEF_EXCLUSIVITY = /exclusiv/i;
const BRIEF_AD_RIGHTS = /\b(ads?|advertis\w+|paid (?:media|promotion)|usage rights|re-?use|re-?purpose|whitelist\w*)\b/i;

export function escalationReason(c: Classification, inv?: Pick<InviteState, "deliverables">): string | null {
  const parts: string[] = [];
  if (c.asksExclusivity && !BRIEF_EXCLUSIVITY.test(inv?.deliverables ?? "")) parts.push("asks for exclusivity");
  if (c.asksAdRights && !BRIEF_AD_RIGHTS.test(inv?.deliverables ?? "")) parts.push("asks for the right to reuse their content in ads");
  if (c.otherTerms.trim()) parts.push(`asks for: ${c.otherTerms.trim()}`);
  return parts.length ? parts.join("; ") : null;
}

export function decideReply(inv: InviteState, c: Classification): Decision {
  const { standardFee: std, maxFee: max } = inv.creator;

  if (isFinal(inv.status)) {
    // Closed invitations never reopen. An opt-out is still honoured.
    return c.optOut && !inv.doNotContact
      ? { patch: { doNotContact: true }, actions: [], event: "Reply after close: asked not to be emailed again" }
      : { patch: {}, actions: [], event: "Reply after close: logged, no action" };
  }

  if (c.optOut) {
    return {
      patch: { status: "DECLINED", doNotContact: true, agreedFee: null },
      actions: [],
      event: "Asked not to be emailed again → DECLINED, no further email",
    };
  }

  const reason = escalationReason(c, inv);
  if (reason) {
    return {
      patch: { status: "ESCALATED", escalationReason: reason },
      actions: [{ type: "escalate", reason }, { type: "mail", kind: "holding" }],
      event: `Needs team review (${reason}) → ESCALATED`,
    };
  }

  const confirm = (fee: number, why: string): Decision => ({
    patch: { status: "CONFIRMED", agreedFee: fee },
    actions: [{ type: "mail", kind: "confirm", fee }],
    event: `${why} → CONFIRMED at ${fee}`,
  });
  const no = (kind: MailKind, status: Status, why: string): Decision => ({
    patch: { status, agreedFee: null },
    actions: [{ type: "mail", kind }],
    event: `${why} → ${status}`,
  });

  if (c.intent === "ACCEPT") return confirm(offerOnTable(inv), "Accepted the offer");

  if (c.intent === "COUNTER" && c.fee !== null) {
    if (c.fee <= max) {
      // "A deal exists only when a creator has clearly said yes to a specific fee."
      if (c.commits) return confirm(c.fee, c.fee > std ? "Said yes to a higher fee, within approved maximum" : "Said yes to a fee");
      // An ask within the maximum can be agreed to, but it is not a deal until they say yes to it.
      return {
        patch: { pendingFee: c.fee },
        actions: [{ type: "mail", kind: "agree", fee: c.fee }],
        event: `Asked for ${c.fee}, within approved maximum → agreed to ${c.fee}, waiting for their yes`,
      };
    }
    if (!inv.counterSent) {
      return {
        patch: { counterSent: true, pendingFee: null },
        actions: [{ type: "mail", kind: "counter", fee: max }],
        event: `Asked above maximum → one counter at ${max}`,
      };
    }
    return no("polite_no", "DECLINED", "Still wants more than the maximum");
  }

  if (c.intent === "DECLINE") return no("decline_ack", "DECLINED", "Declined");

  // UNCLEAR (or a counter with no usable fee)
  if (!inv.clarifySent) {
    return { patch: { clarifySent: true }, actions: [{ type: "mail", kind: "clarify" }], event: "Unclear reply → asked once for clarification" };
  }
  return no("polite_no", "DECLINED", "Still unclear after clarification, treated as a no");
}

// Timer-driven decisions: the follow-ups, the cut-off, and the hard stop.
export function decideSweep(inv: InviteState, now: number, createdAt: number, t: Timers): Decision | null {
  if (isFinal(inv.status)) return null;
  // The clock runs from the upload: wait half the window for replies, one follow-up to the silent, wait the other half, then close.
  // campaigns saved before this have timers without a window: they keep their old single deadline.
  const windowMs = t.windowMs ?? t.hardMs;
  const start = createdAt;
  // A creator we are mid-conversation with (we sent a counter or a question) gets longer to answer than someone who never replied.
  const engaged = inv.counterSent || inv.clarifySent || inv.pendingFee != null;
  const closeAt = engaged ? Math.max(start + windowMs, inv.lastOutboundAt + (t.negotiationMs ?? 0)) : start + windowMs;
  const end = Math.min(closeAt, createdAt + t.hardMs);
  if (now >= end) {
    return { patch: { status: "NO_RESPONSE", agreedFee: null }, actions: [], event: "Time is up with no answer → NO_RESPONSE" };
  }
  // campaigns saved before follow-ups were counted have reminderSent instead of reminders
  const sent = inv.reminders ?? ((inv as { reminderSent?: boolean }).reminderSent ? 1 : 0);
  const max = t.reminders ?? 1;
  // one follow-up, halfway through the window, and never right after we wrote to them (counter, question)
  const due = Math.max(start + windowMs / 2, inv.lastOutboundAt + (t.reminderGapMs ?? 0));
  if (sent < max && now >= due) {
    const n = sent + 1;
    return { patch: { reminders: n }, actions: [{ type: "mail", kind: "reminder" }], event: `No reply → follow-up ${n} of ${max} sent` };
  }
  return null;
}

// The brief allows four statuses. An invitation we could not send because the roster row was incomplete is handed to the
// manager, so it reads ESCALATED (she also gets an ESCALATION email for it).
export const summaryLine = (inv: Pick<InviteState, "inviteId" | "status" | "agreedFee">) =>
  `${inv.inviteId} | ${inv.status === "OFFERED" ? "NO_RESPONSE" : inv.status === "MISSING_DATA" ? "ESCALATED" : inv.status} | ${
    inv.status === "CONFIRMED" && inv.agreedFee !== null ? inv.agreedFee : "-"
  }`;
