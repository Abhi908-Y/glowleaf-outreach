// Orchestration: creates a run, applies replies and timers, and sends the one summary.
import { randomBytes } from "node:crypto";
import { classifyReply } from "./classify";
import { cfg } from "./config";
import { creatorMail, escalationMail, missingDataMail, offerIntro, summaryMail } from "./emails";
import { fetchInbound, gmailAccount, type Inbound } from "./gmail";
import { lifecycle } from "./lifecycle";
import { logMail, sendMails, type OutMail } from "./mail";
import type { Parsed } from "./parse";
import { decideReply, decideSweep, offerOnTable, summaryLine, type Decision } from "./rules";
import { store } from "./store";
import { isFinal, type InviteState, type MailRecord, type ManagerSummary, type Run, type Summary } from "./types";
import { mapLimit } from "./util";

export const invKey = (runId: string, inviteId: string) => `inv:${runId}:${inviteId}`;
const saveInvite = (inv: InviteState) => store().put(invKey(inv.runId, inv.inviteId), inv);

export const loadRun = (id: string) => store().get<Run>(`run:${id}`);
export const loadInvites = async (runId: string) =>
  (await store().list<InviteState>(`inv:${runId}:`)).sort((a, b) => a.order - b.order);

// Campaign numbers count up from 1. Claiming each number makes two uploads at once get different numbers.
async function nextCampaignNumber() {
  let n = (await store().list<Run>("run:")).length + 1;
  while (!(await store().claim(`campaign-number:${n}`))) n++;
  return n;
}

export async function createRun(parsed: Parsed, opts: { fileName: string; name?: string; warnings?: Run["warnings"] }): Promise<Run> {
  const id = randomBytes(5).toString("hex");
  const mode = cfg.mailMode();
  const now = Date.now();
  const name = opts.name?.trim().slice(0, 80) || parsed.invitations[0]?.campaign || "Untitled campaign";
  const run: Run = {
    id, number: await nextCampaignNumber(), name, warnings: opts.warnings?.length ? opts.warnings : undefined, createdAt: now, mode, fileName: opts.fileName, total: parsed.invitations.length,
    managerEmails: parsed.managerEmails, timers: cfg.timers(),
  };
  const creators = new Map(parsed.creators.map((c) => [c.id, c]));
  const invites: InviteState[] = parsed.invitations.map((v, i) => ({
    runId: id, order: i + 1, inviteId: v.inviteId, creator: creators.get(v.creatorId)!, campaign: v.campaign,
    deliverables: v.deliverables, postDeadline: v.postDeadline, managerEmail: v.managerEmail,
    status: v.missing?.length ? "MISSING_DATA" : "OFFERED", agreedFee: null, counterSent: false, clarifySent: false, reminders: 0,
    doNotContact: false, escalationReason: null, missing: v.missing,
    lastEvent: v.missing?.length ? `Not emailed: the sheet is missing ${v.missing.join(", ")}` : "Offer drafted", lastOutboundAt: now, updatedAt: now,
  }));
  await store().put(`run:${id}`, run);

  // An influencer with missing data is never emailed; the rest get their offer.
  const sendable = invites.filter((i) => i.status === "OFFERED");
  const introAiUntil = Date.now() + 10_000; // after this the plain template opener is used
  const intros = await mapLimit(sendable, 10, (inv) => offerIntro(inv, Date.now() < introAiUntil));
  const mails: OutMail[] = sendable.map((inv, k) => ({
    to: inv.creator.email, ...creatorMail("offer", inv, undefined, intros[k]),
    kind: "offer", inviteId: inv.inviteId,
  }));
  const records = await sendMails(id, mode, mails);

  const failed: InviteState[] = [];
  records.forEach((r, k) => {
    const inv = sendable[k];
    if (r.status === "failed") {
      inv.status = "ESCALATED";
      inv.escalationReason = `could not be emailed: ${r.error}`;
      inv.lastEvent = `Offer email failed (${r.error}) → ESCALATED`;
      failed.push(inv);
    } else {
      inv.lastEvent = r.status === "sent" ? "Offer emailed" : "Offer logged (test mode, not sent)";
      inv.lastOutboundAt = r.at; // the follow-up timer starts when the offer actually left
    }
  });
  await Promise.all(invites.map(saveInvite));
  for (const inv of failed) {
    const m = escalationMail(inv, inv.escalationReason!, "(no reply: the offer never reached the creator)");
    await sendMails(id, mode, [{ to: inv.managerEmail, ...m, kind: "escalation", inviteId: inv.inviteId }]);
  }
  // Incomplete rows are handed to the manager in an ESCALATION email, in the brief's own terms.
  await sendMails(id, mode, invites.filter((i) => i.status === "MISSING_DATA").map((inv) => ({ to: inv.managerEmail, ...missingDataMail(inv), kind: "escalation" as const, inviteId: inv.inviteId })));

  const replyAiUntil = Date.now() + 10_000; // sheet replies after this are read by the keyword reader
  for (const r of parsed.replies) await handleReply(id, r.inviteId, r.text, { via: "sheet", ai: Date.now() < replyAiUntil });
  await maybeFinalize(run);
  return run;
}

export async function handleReply(
  runId: string, inviteId: string, text: string, meta: { via: string; subject?: string; from?: string; ai?: boolean; at?: number },
): Promise<InviteState | null> {
  const run = await loadRun(runId);
  const inv = run && (await store().get<InviteState>(invKey(runId, inviteId)));
  if (!run || !inv) return null;
  await logMail({
    runId, at: meta.at ?? Date.now(), direction: "in", inviteId, to: "Glowleaf", from: meta.from || inv.creator.email,
    subject: meta.subject || `Re: [${inviteId}]`, body: text, kind: "reply", status: "received",
  });
  const cls = await classifyReply(text, offerOnTable(inv), { ai: meta.ai !== false });
  return apply(run, inv, decideReply(inv, cls), text);
}

async function apply(run: Run, inv: InviteState, d: Decision, replyText: string): Promise<InviteState> {
  const now = Date.now();
  const wasFinal = isFinal(inv.status);
  Object.assign(inv, d.patch);
  inv.lastEvent = d.event;
  inv.updatedAt = now;

  const mails: OutMail[] = [];
  for (const a of d.actions) {
    if (a.type === "escalate") {
      mails.push({ to: inv.managerEmail, ...escalationMail(inv, a.reason, replyText), kind: "escalation", inviteId: inv.inviteId });
    } else if (!inv.doNotContact) {
      mails.push({ to: inv.creator.email, ...creatorMail(a.kind, inv, a.fee ?? offerOnTable(inv)), kind: a.kind, inviteId: inv.inviteId });
    }
  }
  const sent = await sendMails(run.id, run.mode, mails);
  if (sent.some((r) => r.kind !== "escalation" && r.status !== "failed")) inv.lastOutboundAt = now;
  const bad = sent.find((r) => r.status === "failed");
  if (bad) inv.lastEvent += ` (email failed: ${bad.error})`;

  await saveInvite(inv);
  if (!wasFinal && isFinal(inv.status)) await maybeFinalize(run);
  return inv;
}

// Which invitation does an incoming Gmail message answer? First by Gmail thread, then by the [INV-xxx] tag plus sender.
async function matchInbound(m: Inbound): Promise<{ runId: string; inviteId: string } | null> {
  const t = await store().get<{ runId: string; inviteId: string }>(`thread:${m.threadId}`);
  if (t) return t;
  const tag = m.subject.match(/\[(INV-[^\]]+)\]/i)?.[1]?.toUpperCase();
  if (!tag) return null;
  const runs = (await store().list<Run>("run:")).sort((a, b) => b.createdAt - a.createdAt);
  const base = (e: string) => e.toLowerCase().replace(/\+[^@]*@/, "@"); // name+tag@gmail.com replies come from name@gmail.com
  for (const r of runs) {
    const inv = (await loadInvites(r.id)).find((i) => i.inviteId.toUpperCase() === tag && base(i.creator.email) === base(m.from));
    if (inv) return { runId: r.id, inviteId: inv.inviteId };
  }
  // A test script may answer as a creator from the connected mailbox itself. Mail Glowleaf sent is filtered out earlier,
  // so what is left from our own address is a scripted reply: trust the tag, newest campaign that is still open first.
  const mine = (await gmailAccount())?.email;
  if (mine && base(m.from) === base(mine)) {
    const hits: { runId: string; inv: InviteState }[] = [];
    for (const r of runs) { const inv = (await loadInvites(r.id)).find((i) => i.inviteId.toUpperCase() === tag); if (inv) hits.push({ runId: r.id, inv }); }
    const pick = hits.find((h) => !isFinal(h.inv.status)) ?? hits[0];
    if (pick) return { runId: pick.runId, inviteId: pick.inv.inviteId };
  }
  return null;
}

// Reads new mail from the connected Gmail and feeds each creator reply into the rules. Safe to call often.
export async function pollInbox() {
  if (cfg.mailMode() !== "live") return 0;
  const runs = await store().list<Run>("run:");
  const open = [];
  for (const r of runs) if (!(await store().get(`summary:${r.id}`))) open.push(r);
  if (!open.length) return 0;
  const last = await store().get<{ at: number }>("gmail:lastpoll");
  if (last && Date.now() - last.at < 4_000) return 0; // many dashboards polling at once still read Gmail only every few seconds
  await store().put("gmail:lastpoll", { at: Date.now() });
  let handled = 0;
  try {
    const since = Math.min(...open.map((r) => r.createdAt)) - 60_000;
    const msgs = (await fetchInbound(since)).filter((m) => !/mailer-daemon|postmaster/i.test(m.from) && m.text);
    // Match all at once, then handle different invitations in parallel (replies to one invitation stay in order).
    const hits = (await mapLimit(msgs, 8, async (m) => ({ m, hit: await matchInbound(m) }))).filter((x) => x.hit);
    const byInvite = new Map<string, typeof hits>();
    for (const x of hits) byInvite.set(`${x.hit!.runId}:${x.hit!.inviteId}`, [...(byInvite.get(`${x.hit!.runId}:${x.hit!.inviteId}`) ?? []), x]);
    await mapLimit([...byInvite.values()], 8, async (list) => {
      for (const { m, hit } of list.sort((a, b) => a.m.at - b.m.at)) {
        await handleReply(hit!.runId, hit!.inviteId, m.text.slice(0, 4000), { via: "gmail", subject: m.subject, from: m.from, at: m.at });
        handled++;
      }
    });
    await store().put("gmail:error", null);
  } catch (e) {
    await store().put("gmail:error", { message: e instanceof Error ? e.message : String(e), at: Date.now() });
  }
  return handled;
}

export async function sweepRun(runId: string) {
  const run = await loadRun(runId);
  if (!run || (await store().get<Summary>(`summary:${runId}`))) return;
  const now = Date.now();
  for (const inv of await loadInvites(runId)) {
    const d = decideSweep(inv, now, run.createdAt, run.timers);
    if (d) await apply(run, inv, d, "");
  }
  await maybeFinalize(run);
}

// What the dashboard poll and the scheduler call: read new replies, then run the timers.
export async function refresh(runId: string) {
  await pollInbox();
  await sweepRun(runId);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Keeps one run moving on its own, so it finishes even if nobody has the page open: read replies, send follow-ups,
// close the silent ones, send each manager's summary. Stops as soon as everyone is dealt with.
export async function driveRun(runId: string, maxMs: number) {
  const until = Date.now() + maxMs;
  while (Date.now() < until) {
    await refresh(runId);
    if ((await loadInvites(runId)).every((i) => isFinal(i.status))) return;
    await sleep(4_000);
  }
}

// Runs the loop for a few minutes, then hands over to a fresh function until the run is finished, so replies that
// arrive late are still read within seconds. The 5-minute scheduler and open dashboards are backups.
export async function driveChain(runId: string, origin: string) {
  await driveRun(runId, 240_000);
  if ((await loadInvites(runId)).every((i) => isFinal(i.status))) return;
  const secret = process.env.CRON_SECRET;
  if (!secret) return;
  await fetch(`${origin}/api/drive`, {
    method: "POST",
    headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
    body: JSON.stringify({ runId }),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => {});
}

// Every open run, for the scheduler.
export async function sweepAll() {
  await pollInbox();
  const runs = await store().list<Run>("run:");
  let swept = 0;
  for (const r of runs) {
    if (!(await store().get(`summary:${r.id}`))) { await sweepRun(r.id); swept++; }
  }
  return swept;
}

// Each manager gets one summary of their own creators as soon as all of those are dealt with.
// The run-level summary (every line) is recorded once the whole sheet is done.
export async function maybeFinalize(run: Run) {
  const invites = await loadInvites(run.id);
  if (invites.length < run.total) return;
  const groups = new Map<string, InviteState[]>();
  for (const inv of invites) {
    const k = inv.managerEmail.toLowerCase();
    groups.set(k, [...(groups.get(k) ?? []), inv]);
  }
  for (const [k, list] of groups) {
    if (list.some((x) => !isFinal(x.status))) continue;
    if (!(await store().claim(`msummary:${run.id}:${k}`))) continue; // another call is sending it
    const lines = list.map(summaryLine);
    const [rec] = await sendMails(run.id, run.mode, [{ to: list[0].managerEmail, ...summaryMail(lines), kind: "summary", inviteId: null }]);
    const s: ManagerSummary = { manager: list[0].managerEmail, lines, sentAt: Date.now(), mailStatus: rec?.status };
    await store().put(`msummary:${run.id}:${k}`, s);
  }
  if (invites.some((x) => !isFinal(x.status))) return;
  if (!(await store().claim(`summary:${run.id}`))) return;
  const sent = (await store().list<Partial<ManagerSummary>>(`msummary:${run.id}:`)).filter((x) => x.lines);
  const summary: Summary = {
    claimedAt: Date.now(), sentAt: Date.now(), lines: invites.map(summaryLine), to: [...groups.values()].map((l) => l[0].managerEmail),
    mailStatus: sent.some((x) => x.mailStatus === "failed") ? "failed" : sent[0]?.mailStatus,
  };
  await store().put(`summary:${run.id}`, summary);
}

export async function getView(runId: string) {
  const run = await loadRun(runId);
  if (!run) return null;
  const [invites, mails, summary, managerSummaries] = await Promise.all([
    loadInvites(runId),
    store().list<MailRecord>(`mail:${runId}:`),
    store().get<Summary>(`summary:${runId}`),
    store().list<Partial<ManagerSummary>>(`msummary:${runId}:`),
  ]);
  const done = invites.filter((i) => isFinal(i.status)).length;
  return {
    run, invites, mails, summary: summary?.lines ? summary : null, done, total: run.total,
    managerSummaries: managerSummaries.filter((m): m is ManagerSummary => Boolean(m.lines)),
  };
}

// Every saved campaign, newest first, with the numbers the Campaigns page shows.
export async function listCampaigns(limit = 50) {
  const runs = (await store().list<Run>("run:")).sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
  return Promise.all(
    runs.map(async (run) => {
      const invites = await loadInvites(run.id);
      const L = lifecycle(invites, []);
      return {
        run,
        done: invites.filter((i) => isFinal(i.status)).length,
        confirmed: L.onboarded,
        committed: L.total,
        noResponse: L.byOutcome.no_response,
        missingData: L.byOutcome.missing_data,
        escalated: L.byOutcome.escalated,
      };
    }),
  );
}
