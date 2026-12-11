// Email wording. Fees, dates and deliverables always come from the sheet, never from the AI.
// The only AI text is a short personal opener, and it is discarded if it contains a digit.
import { geminiText } from "./classify";
import { inr } from "./config";
import type { InviteState, Issue, MailKind } from "./types";

const first = (name: string) => name.trim().split(/\s+/)[0] || "there";
const callName = (inv: InviteState) => (inv.creator.name === inv.creator.id ? "" : inv.creator.name); // no name on the sheet: the id stands in
// Subjects stay plain ASCII (INR, not the rupee sign) so the raw header is readable by any mail script.
const inrSubject = (n: number) => `INR ${n.toLocaleString("en-IN")}`;
const sign = "\nWarm regards,\nGlowleaf Creator Team";

export async function offerIntro(inv: InviteState, useAI = true): Promise<string> {
  const fallback = `We love your ${inv.creator.niche ? inv.creator.niche.toLowerCase() + " " : ""}content and would love to work together on our upcoming "${inv.campaign}" campaign.`;
  const t = !useAI ? null : await geminiText(
    `Write two warm, natural sentences from the skincare brand Glowleaf telling a ${inv.creator.niche} creator ${callName(inv) ? `named ${first(callName(inv))}` : ""} that we love their content and would love to work together on a campaign called "${inv.campaign}". Plain text only. Do not mention money, fees, numbers, dates, exclusivity or any commitment, and do not ask any question.`,
  );
  const clean = t?.replace(/\s+/g, " ").trim();
  return clean && clean.length < 400 && !/\d|₹|rs\.|exclusiv/i.test(clean) ? clean : fallback;
}

export function creatorMail(kind: MailKind, inv: InviteState, fee?: number, intro?: string): { subject: string; text: string } {
  const id = `[${inv.inviteId}]`;
  const hi = `Hi ${first(callName(inv))},\n\n`;
  const camp = inv.campaign;
  switch (kind) {
    case "offer":
      return {
        subject: `${id} Paid collaboration invite: ${camp}`,
        text: `${hi}${intro}\n\nHere are the details:\n- Campaign: ${camp}\n- What we need: ${inv.deliverables}\n- Post by: ${inv.postDeadline}\n- Fee: ${inr(inv.creator.standardFee)}\n\nIf you're interested, please reply to this email and we'll take it from there.\n${sign}`,
      };
    case "confirm":
      return {
        subject: `${id} Confirmed: ${inrSubject(fee ?? 0)} for ${camp}`,
        text: `${hi}Wonderful, you're confirmed for "${camp}" at ${inr(fee ?? 0)}.\n\nDeliverables: ${inv.deliverables}\nPost by: ${inv.postDeadline}\n\nWe'll be in touch with the brief and payment details shortly.\n${sign}`,
      };
    case "counter":
      return {
        subject: `${id} Our best offer for ${camp}: ${inrSubject(fee ?? 0)}`,
        text: `${hi}Thank you for sharing your rate. The most we can offer for "${camp}" is ${inr(fee ?? 0)}.\n\nIf that works for you, please reply to this email and we'll lock it in.\n${sign}`,
      };
    case "agree":
      return {
        subject: `${id} We can do ${inrSubject(fee ?? 0)} for ${camp}`,
        text: `${hi}Thanks for coming back to us. We can do ${inr(fee ?? 0)} for "${camp}".\n\nIf that works for you, please reply "yes" and we'll lock it in.\n${sign}`,
      };
    case "polite_no":
      return {
        subject: `${id} Thank you, ${first(callName(inv))}`,
        text: `${hi}Thank you for your time and for considering "${camp}". We're not able to move beyond our approved budget this time, so we'll step back here. We'd love to work together on a future campaign.\n${sign}`,
      };
    case "decline_ack":
      return {
        subject: `${id} Thanks for letting us know`,
        text: `${hi}Thanks for letting us know about "${camp}". We completely understand and hope to collaborate another time.\n${sign}`,
      };
    case "clarify":
      return {
        subject: `${id} Quick question about ${camp}`,
        text: `${hi}Thanks for getting back to us. We want to be sure we've understood you: could you reply with a clear "Yes" or "No" for "${camp}", and the fee you'd be happy with?\n${sign}`,
      };
    case "reminder":
      return {
        subject: `${id} Reconnecting: ${camp}`,
        text: `${hi}Reconnecting about our invite for "${camp}" (${inr(fee ?? inv.creator.standardFee)} for ${inv.deliverables}, post by ${inv.postDeadline}). If you're interested, please reply to this email, or let us know if it's not for you.\n${sign}`,
      };
    case "holding":
      return {
        subject: `${id} Passing this to our team`,
        text: `${hi}Thanks for your reply on "${camp}". We've passed your request to our brand manager, who is reviewing it and will get back to you directly.\n${sign}`,
      };
    default:
      return { subject: id, text: "" };
  }
}

export function escalationMail(inv: InviteState, reason: string, replyText: string) {
  return {
    subject: `ESCALATION [${inv.inviteId}]`,
    text: `${inv.inviteId} needs your decision.\n\nCreator: ${inv.creator.name} <${inv.creator.email}>\nCampaign: ${inv.campaign}\nDeliverables: ${inv.deliverables}\nStandard fee on file: ${inr(inv.creator.standardFee)} (approved maximum ${inr(inv.creator.maxFee)})\n\nWhy: the creator ${reason}.\nThis was not in the brief, so we have neither agreed nor refused. The creator has only been told you will get back to them.\n\nTheir reply:\n"${replyText.slice(0, 1500)}"\n`,
  };
}

// An invitation whose roster row is incomplete is never sent to the creator; the manager decides what to do about it.
export function missingDataMail(inv: InviteState) {
  return {
    subject: `ESCALATION [${inv.inviteId}]`,
    text: `${inv.inviteId} needs your decision.\n\nCreator: ${inv.creator.name} <${inv.creator.email}>\nCampaign: ${inv.campaign || "(missing)"}\nDeliverables: ${inv.deliverables || "(missing)"}\n\nWhy: the roster is missing ${(inv.missing ?? []).join(", ")}, so no offer could be sent.\nNothing has been emailed to the creator. Please complete the roster and upload it again, or contact the creator yourself.\n`,
  };
}

// Exactly what the brief asks for: one line per invitation, nothing else.
export function summaryMail(lines: string[]) {
  return { subject: "Creator outreach summary", text: `${lines.join("\n")}\n` };
}

export function validationMail(issues: Issue[], fileName: string) {
  return {
    subject: "Creator outreach: your file could not be processed",
    text: `We could not process "${fileName}", so nothing was sent to any creator.\n\nPlease fix the following and upload it again:\n\n${issues
      .map((i) => `- ${i.sheet ? `[${i.sheet}${i.row ? `, row ${i.row}` : ""}] ` : ""}${i.message}`)
      .join("\n")}\n`,
  };
}
