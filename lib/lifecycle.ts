// How each invitation ended, and the campaign totals. Pure functions, used by the dashboard and the results Excel.
import type { InviteState, MailRecord } from "./types";

export type Outcome =
  | "standard" | "negotiated" | "counter_accepted" | "counter_settled"
  | "declined_after_counter" | "declined" | "opt_out" | "escalated" | "no_response" | "waiting";

export const OUTCOME_LABEL: Record<Outcome, string> = {
  standard: "Accepted the standard fee",
  negotiated: "Asked for a different fee within range, agreed",
  counter_accepted: "Asked for more, accepted our counter at the maximum",
  counter_settled: "Asked for more, settled below the maximum after our counter",
  declined_after_counter: "Asked for more than the maximum, politely declined",
  declined: "Declined or unclear",
  opt_out: "Asked not to be emailed again",
  escalated: "Under review: asked for something other than money (exclusivity, ad reuse, other terms)",
  no_response: "No reply after the reconnecting email",
  waiting: "Still waiting",
};

export function outcomeOf(i: InviteState): Outcome {
  if (i.status === "OFFERED") return "waiting";
  if (i.status === "ESCALATED") return "escalated";
  if (i.status === "NO_RESPONSE") return "no_response";
  if (i.status === "CONFIRMED") {
    if (i.counterSent) return i.agreedFee === i.creator.maxFee ? "counter_accepted" : "counter_settled";
    return i.agreedFee === i.creator.standardFee ? "standard" : "negotiated";
  }
  if (i.doNotContact) return "opt_out";
  return i.counterSent ? "declined_after_counter" : "declined";
}

export function lifecycle(invites: InviteState[], mails: MailRecord[]) {
  const replied = new Set(mails.filter((m) => m.direction === "in" && m.inviteId).map((m) => m.inviteId));
  const count = (o: Outcome) => invites.filter((i) => outcomeOf(i) === o).length;
  const confirmed = invites.filter((i) => i.status === "CONFIRMED" && i.agreedFee !== null);
  const total = confirmed.reduce((s, i) => s + (i.agreedFee ?? 0), 0);
  const atStandard = confirmed.reduce((s, i) => s + i.creator.standardFee, 0);
  return {
    offers: invites.length,
    replied: replied.size,
    neverReplied: invites.filter((i) => !replied.has(i.inviteId)).length,
    reminded: invites.filter((i) => i.reminderSent).length,
    repliedAfterReminder: invites.filter((i) => i.reminderSent && replied.has(i.inviteId)).length,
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
