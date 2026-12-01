// One door for every email. "live": sent through the connected Gmail. "simulate" (tests only): logged. Both write the outbox.
import { cfg } from "./config";
import { gmailAccount, sendGmail } from "./gmail";
import { store } from "./store";
import type { MailKind, MailRecord } from "./types";
import { mapLimit } from "./util";

export interface OutMail {
  to: string;
  subject: string;
  text: string;
  kind: MailKind;
  inviteId: string | null;
}

// Mail to a creator opens a Gmail thread; remembering it lets the reply find its invitation.
const TO_CREATOR = new Set<MailKind>(["offer", "confirm", "counter", "polite_no", "decline_ack", "clarify", "reminder", "holding"]);

export async function logMail(r: MailRecord) {
  if (r.runId) await store().put(`mail:${r.runId}:${String(r.at).padStart(14, "0")}-${Math.random().toString(36).slice(2, 6)}`, r);
}

export async function sendMails(runId: string, mode: "live" | "simulate", mails: OutMail[]): Promise<MailRecord[]> {
  if (!mails.length) return [];
  const from = (await gmailAccount())?.email ?? cfg.fromName();
  const records = await mapLimit(mails, 5, async (m): Promise<MailRecord> => {
    let status: MailRecord["status"] = "simulated";
    let error: string | undefined;
    if (mode === "live") {
      try {
        const sent = await sendGmail(m);
        status = "sent";
        if (runId && m.inviteId && TO_CREATOR.has(m.kind)) await store().put(`thread:${sent.threadId}`, { runId, inviteId: m.inviteId });
      } catch (e) {
        status = "failed";
        error = e instanceof Error ? e.message : String(e);
      }
    }
    return { runId, at: Date.now(), direction: "out", inviteId: m.inviteId, to: m.to, from, subject: m.subject, body: m.text, kind: m.kind, status, error };
  });
  await Promise.all(records.map(logMail));
  return records;
}
