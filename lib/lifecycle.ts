// How each invitation ended, and the campaign totals. Pure functions, used by the dashboard and the results Excel.
import type { InviteState, MailRecord } from "./types";

export type Outcome =
  | "standard" | "negotiated" | "counter_accepted" | "counter_settled"
  | "declined_after_counter" | "declined" | "opt_out" | "escalated" | "no_response" | "waiting" | "missing_data";

// What the team sees for each invitation. The stored status codes (and the summary email lines) stay CONFIRMED / DECLINED / ...
export type StatusKey = "CONFIRMED" | "COUNTER" | "OFFERED" | "ESCALATED" | "DECLINED" | "NO_RESPONSE" | "MISSING_DATA";
export const STATUS_LABEL: Record<StatusKey, string> = {
  CONFIRMED: "Confirmed",
  COUNTER: "Counter offer sent",
  OFFERED: "Awaiting reply",
  ESCALATED: "Needs team review",
  DECLINED: "Denied",
  NO_RESPONSE: "No response",
  MISSING_DATA: "Missing data",
};
export const statusKey = (i: Pick<InviteState, "status" | "counterSent">): StatusKey =>
  i.status === "OFFERED" && i.counterSent ? "COUNTER" : i.status;
export const statusLabel = (i: Pick<InviteState, "status" | "counterSent">) => STATUS_LABEL[statusKey(i)];

export const OUTCOME_LABEL: Record<Outcome, string> = {
  standard: "Accepted the standard fee",
  negotiated: "Asked for a different fee within range, agreed",
  counter_accepted: "Asked for more, accepted our counter at the maximum",
  counter_settled: "Asked for more, settled below the maximum after our counter",
  declined_after_counter: "Asked for more than the maximum, did not accept our counter offer: denied",
  declined: "Denied (said no, or stayed unclear after one question)",
  opt_out: "Asked not to be emailed again",
  escalated: "Needs team review: asked for something other than money (exclusivity, ad reuse, other terms)",
  no_response: "No reply after the reconnecting email",
  waiting: "Awaiting a reply (includes counter offers sent)",
  missing_data: "Not emailed: the sheet was missing campaign, deliverables or fee details",
};

export function outcomeOf(i: InviteState): Outcome {
  if (i.status === "OFFERED") return "waiting";
  if (i.status === "ESCALATED") return "escalated";
  if (i.status === "NO_RESPONSE") return "no_response";
  if (i.status === "MISSING_DATA") return "missing_data";
  if (i.status === "CONFIRMED") {
    if (i.counterSent) return i.agreedFee === i.creator.maxFee ? "counter_accepted" : "counter_settled";
    return i.agreedFee === i.creator.standardFee ? "standard" : "negotiated";
  }
  if (i.doNotContact) return "opt_out";
  return i.counterSent ? "declined_after_counter" : "declined";
}

export function lifecycle(invites: InviteState[], mails: MailRecord[]) {
  const replied = new Set(mails.filter((m) => m.direction === "in" && m.inviteId).map((m) => m.inviteId));
  const live = invites.filter((i) => i.status !== "MISSING_DATA"); // missing-data influencers are never emailed
  const count = (o: Outcome) => invites.filter((i) => outcomeOf(i) === o).length;
  const confirmed = invites.filter((i) => i.status === "CONFIRMED" && i.agreedFee !== null);
  const total = confirmed.reduce((s, i) => s + (i.agreedFee ?? 0), 0);
  const atStandard = confirmed.reduce((s, i) => s + i.creator.standardFee, 0);
  return {
    offers: live.length,
    replied: replied.size,
    neverReplied: live.filter((i) => !replied.has(i.inviteId)).length,
    reminded: invites.filter((i) => i.reminders > 0).length,
    repliedAfterReminder: invites.filter((i) => i.reminders > 0 && replied.has(i.inviteId)).length,
    countered: invites.filter((i) => i.counterSent).length,
    byOutcome: Object.fromEntries((Object.keys(OUTCOME_LABEL) as Outcome[]).map((o) => [o, count(o)])) as Record<Outcome, number>,
    onboarded: confirmed.length,
    total,
    average: confirmed.length ? Math.round(total / confirmed.length) : 0,
    atStandard,
    extraVsStandard: total - atStandard,
    ceiling: confirmed.reduce((s, i) => s + i.creator.maxFee, 0),
  };
}
