"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { lifecycle, OUTCOME_LABEL, STATUS_LABEL, statusKey, statusLabel, type Outcome, type StatusKey } from "@/lib/lifecycle";
import type { InviteState, MailRecord, Run } from "@/lib/types";

interface View { run: Run; invites: InviteState[]; mails: MailRecord[]; summary: { lines: string[]; to: string[]; mailStatus?: string } | null; managerSummaries: { manager: string; lines: string[]; sentAt: number; mailStatus?: string }[]; done: number; total: number }
type Tab = "overview" | "sent" | "replies" | "deals" | "missing" | "summary";

const KEYS: StatusKey[] = ["CONFIRMED", "COUNTER", "OFFERED", "ESCALATED", "DECLINED", "NO_RESPONSE", "MISSING_DATA"];
const BOARD = KEYS.filter((k) => k !== "MISSING_DATA");
const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const time = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export default function RunView({ id }: { id: string }) {
  const [v, setV] = useState<View | null>(null);
  const [missing, setMissing] = useState(false);
  const [tab, setTab] = useState<Tab>("overview");
  const finished = useRef(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/runs/${id}`, { cache: "no-store" });
      if (res.status === 404) return setMissing(true);
      const j: View = await res.json();
      finished.current = Boolean(j.summary);
      setV(j);
    } catch { /* keep the last good view; try again on the next poll */ }
  }, [id]);

  useEffect(() => {
    load();
    const t = setInterval(() => { if (!finished.current) load(); }, 3000);
    return () => clearInterval(t);
  }, [load]);


  if (missing) return <div className="card"><h2>Run not found</h2><p className="muted">This link is wrong, or the server restarted and no database is configured to keep runs.</p></div>;
  if (!v) return <p className="muted">Loading…</p>;

  const { run, invites, mails, summary } = v;
  const sent = mails.filter((m) => m.direction === "out" && m.kind !== "escalation" && m.kind !== "summary" && m.kind !== "validation");
  const replies = mails.filter((m) => m.direction === "in");
  const toManager = mails.filter((m) => m.kind === "escalation" || m.kind === "summary");
  const counts = Object.fromEntries(KEYS.map((k) => [k, invites.filter((i) => statusKey(i) === k).length])) as Record<StatusKey, number>;
  const campaigns = [...new Set(invites.map((i) => i.campaign))].join(", ");
  const byId = new Map(invites.map((i) => [i.inviteId, i]));

  const nav: { key: Tab; name: string; n?: number }[] = [
    { key: "overview", name: "Overview", n: v.total },
    { key: "sent", name: "Outreach", n: sent.length },
    { key: "replies", name: "Replies received", n: replies.length },
    { key: "deals", name: "Deals", n: counts.CONFIRMED },
    { key: "missing", name: "Missing data", n: counts.MISSING_DATA },
    { key: "summary", name: "Summary", n: v.managerSummaries.length },
  ];

  return (
    <>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
        <div>
          <div className="small" style={{ marginBottom: 2 }}><Link href="/campaigns">← All campaigns</Link> <span className="muted">· Campaign #{run.number}</span></div>
          <h1 style={{ marginBottom: 6, marginTop: 4 }}>{run.name || campaigns}</h1>
          <span className="badge mode">LIVE · real emails</span>{" "}
          <span className="muted small">{run.fileName} · started {time(run.createdAt)}</span>
        </div>
        <div className="row">
          <a className="btn" href={`/api/runs/${id}/outcome`}>Download results (.xlsx)</a>
        </div>
      </div>

      <div className="shell">
        <nav className="side">
          {nav.map((t) => (
            <button key={t.key} className={tab === t.key ? "on" : ""} onClick={() => setTab(t.key)}>
              {t.name} <span className="n">{t.n}</span>
            </button>
          ))}
        </nav>

        <div>
          <ProgressBanner run={run} done={v.done} total={v.total} onExtend={async () => { await fetch(`/api/runs/${id}/extend`, { method: "POST" }); await load(); }} />

          {run.warnings && run.warnings.length > 0 && (
            <div className="notice">
              <strong>Heads up: some information in the sheet was missing, so the campaign ran with gaps.</strong>
              {run.warnings.slice(0, 6).map((w, k) => <div key={k} className="small">{w.sheet ? `${w.sheet}${w.row ? `, row ${w.row}` : ""}: ` : ""}{w.message}</div>)}
              {run.warnings.length > 6 && <div className="small">…and {run.warnings.length - 6} more.</div>}
            </div>
          )}

          {tab === "overview" && (
            <>
              <div className="stats">
                <div className="stat"><b>{v.done}/{v.total}</b><span className="muted small">dealt with</span></div>
                {KEYS.filter((k) => counts[k]).map((k) => (
                  <div className="stat" key={k}><b>{counts[k]}</b><span className={`badge ${k}`}>{STATUS_LABEL[k]}</span></div>
                ))}
              </div>
              <div className="bar" style={{ marginBottom: 20 }}><i style={{ width: `${(v.done / Math.max(v.total, 1)) * 100}%` }} /></div>
              {!summary && <p className="muted">Waiting on {v.total - v.done} creator{v.total - v.done === 1 ? "" : "s"}. The summary is emailed once everyone is dealt with.</p>}
              <LifecycleCard invites={invites} mails={mails} />
              <h2>Invitations</h2>
              {invites.map((i) => (
                <details className="inv" key={i.inviteId}>
                  <summary>
                    <b>{i.inviteId}</b>
                    <span>{i.creator.name}<br /><span className="muted small">{i.creator.email}</span></span>
                    <span className="small">{i.status === "MISSING_DATA" ? <span className="muted">fees not used</span> : <>{inr(i.creator.standardFee)} <span className="muted">(max {inr(i.creator.maxFee)})</span></>}</span>
                    <span>
                      <span className={`badge ${statusKey(i)}`}>{statusLabel(i)}</span>
                      {i.status === "CONFIRMED" && i.agreedFee !== null && <b> {inr(i.agreedFee)}</b>}
                    </span>
                    <span className="muted small">{i.lastEvent}</span>
                  </summary>
                  <div className="thread">
                    {i.escalationReason && <div className="msg mgr"><div className="meta">Needs team review</div>{i.escalationReason}</div>}
                    {mails.filter((m) => m.inviteId === i.inviteId).map((m, k) => (
                      <div key={k} className={`msg ${m.kind === "escalation" ? "mgr" : m.direction}`}>
                        <div className="meta">
                          {time(m.at)} · {m.direction === "in" ? `from ${m.from}` : `to ${m.to}`} · <b>{m.subject}</b>
                          {m.status === "simulated" && " · not delivered"}
                          {m.status === "failed" && ` · FAILED: ${m.error}`}
                        </div>
                        {m.body}
                      </div>
                    ))}
                  </div>
                </details>
              ))}
            </>
          )}

          {tab === "sent" && (
            <>
              <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
                <h2 style={{ margin: 0 }}>Outreach: every email sent to creators</h2>
                <a className="btn small" href={`/api/runs/${id}/export?kind=outreach`}>Download all outreach (.xlsx)</a>
              </div>
              {!sent.length && <p className="muted">Nothing sent yet.</p>}
              {sent.map((m, k) => (
                <details className="mail" key={k}>
                  <summary>
                    <span className="muted small">{time(m.at)}</span>
                    <span><b>{m.subject}</b><br /><span className="muted small">to {m.to}</span></span>
                    <span><span className="kind">{m.kind.replace("_", " ")}</span>{m.status === "simulated" && <span className="muted small"> · not delivered</span>}{m.status === "failed" && <span className="small" style={{ color: "var(--red)" }}> · failed</span>}</span>
                  </summary>
                  <div className="body">{m.body}</div>
                </details>
              ))}
            </>
          )}

          {tab === "replies" && (
            <>
              <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
                <h2 style={{ margin: 0 }}>Replies received</h2>
                <a className="btn small ghost" href={`/api/runs/${id}/export?kind=replies`}>Download replies (.xlsx)</a>
              </div>
              {!replies.length && <p className="muted">No replies yet.</p>}
              {[...replies].reverse().map((m, k) => {
                const inv = m.inviteId ? byId.get(m.inviteId) : undefined;
                return (
                  <details className="mail" key={k} open={k === 0}>
                    <summary>
                      <span className="muted small">{time(m.at)}</span>
                      <span><b>{inv?.creator.name ?? m.from}</b> <span className="muted small">{m.inviteId}</span></span>
                      {inv && <span className={`badge ${statusKey(inv)}`}>{statusLabel(inv)}</span>}
                    </summary>
                    <div className="body">
                      {m.body}
                      {inv && <p className="muted small" style={{ margin: "10px 0 0" }}>Now: {inv.lastEvent}</p>}
                    </div>
                  </details>
                );
              })}
            </>
          )}

          {tab === "missing" && (
            <>
              <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
                <h2 style={{ margin: 0 }}>Missing data</h2>
              </div>
              <p className="muted">These influencers were not emailed because the sheet left out something needed for the offer: the campaign name, the deliverables, the posting deadline, or the standard or maximum fee. Fix the sheet and upload it again for them. Their manager is told in the summary.</p>
              {!counts.MISSING_DATA && <p className="muted">Nothing is missing in this sheet.</p>}
              {invites.filter((i) => i.status === "MISSING_DATA").map((i) => (
                <div className="mail" key={i.inviteId} style={{ padding: "12px 14px" }}>
                  <b>{i.creator.name}</b> <span className="muted small">{i.inviteId} · {i.creator.email} · manager {i.managerEmail}</span>
                  <div style={{ marginTop: 6 }}>
                    {(i.missing ?? []).map((m) => <span key={m} className="badge MISSING_DATA" style={{ marginRight: 6 }}>missing: {m}</span>)}
                  </div>
                  <div className="muted small" style={{ marginTop: 6 }}>Campaign: {i.campaign || "—"} · Deliverables: {i.deliverables || "—"} · Post by: {i.postDeadline || "—"}</div>
                </div>
              ))}
            </>
          )}

          {tab === "deals" && (
            <>
              <h2>Deals</h2>
              <p className="muted">
                {inr(invites.reduce((s, i) => s + (i.status === "CONFIRMED" ? i.agreedFee ?? 0 : 0), 0))} committed across {counts.CONFIRMED} confirmed creator{counts.CONFIRMED === 1 ? "" : "s"}.
              </p>
              <div className="board">
                {BOARD.map((s) => (
                  <div className="col" key={s}>
                    <h3><span className={`badge ${s}`}>{STATUS_LABEL[s]}</span><span className="muted">{counts[s]}</span></h3>
                    {invites.filter((i) => statusKey(i) === s).map((i) => (
                      <div className="deal" key={i.inviteId}>
                        <b>{i.creator.name}</b> <span className="muted small">{i.inviteId}</span>
                        {s === "CONFIRMED" && i.agreedFee !== null && <div>{inr(i.agreedFee)}</div>}
                        {s === "ESCALATED" && <div className="muted small">{i.escalationReason}</div>}
                      </div>
                    ))}
                    {!counts[s] && <span className="muted small">None</span>}
                  </div>
                ))}
              </div>
            </>
          )}

          {tab === "summary" && (
            <>
              <h2>Creator outreach summary, per manager</h2>
              <p className="muted small" style={{ marginTop: 0 }}>Each manager gets one email with only their own creators, as soon as all of those are dealt with.</p>
              {[...new Set(invites.map((i) => i.managerEmail))].map((mgr) => {
                const mine = invites.filter((i) => i.managerEmail === mgr);
                const open = mine.filter((i) => i.status === "OFFERED").length;
                const sentSummary = v.managerSummaries.find((m) => m.manager.toLowerCase() === mgr.toLowerCase());
                return (
                  <div className="card" key={mgr}>
                    <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
                      <b>{mgr}</b>
                      <span className="muted small">{mine.length} creator{mine.length === 1 ? "" : "s"} · {mine.length - open}/{mine.length} dealt with</span>
                    </div>
                    {sentSummary ? (
                      <>
                        <pre className="mono">{sentSummary.lines.join("\n")}</pre>
                        <p className="muted small" style={{ margin: 0 }}>
                          Emailed once to {mgr}{sentSummary.mailStatus === "failed" ? " (sending failed, see the outbox in the download)" : ""}.
                        </p>
                      </>
                    ) : <p className="muted" style={{ margin: 0 }}>Not sent yet: waiting on {open} creator{open === 1 ? "" : "s"}.</p>}
                  </div>
                );
              })}
              <h2 style={{ marginTop: 24 }}>Emails to the manager</h2>
              {!toManager.length && <p className="muted">None yet.</p>}
              {[...toManager].reverse().map((m, k) => (
                <details className="mail" key={k}>
                  <summary>
                    <span className="muted small">{time(m.at)}</span>
                    <span><b>{m.subject}</b><br /><span className="muted small">to {m.to}</span></span>
                    <span className="kind">{m.kind}</span>
                  </summary>
                  <div className="body">{m.body}</div>
                </details>
              ))}
            </>
          )}
        </div>
      </div>
    </>
  );
}

// The banner at the top: the countdown to the managers' summary, with a button to add five minutes.
function ProgressBanner({ run, done, total, onExtend }: { run: Run; done: number; total: number; onExtend: () => Promise<void> }) {
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (done >= total) {
    return (
      <div className="notice done">
        <strong>All done.</strong> Every influencer has been dealt with, and each manager has been emailed their own summary. Download the results below.
      </div>
    );
  }
  const windowMs = run.timers.windowMs ?? run.timers.hardMs;
  const mins = Math.round((windowMs / 60000) * 10) / 10;
  if (!run.firstReplyAt) {
    return (
      <div className="notice running">
        <strong>Offers are out. We are waiting for the first reply.</strong>
        The {mins} minute countdown starts as soon as it arrives. {mins} minutes after that, a summary is sent to each manager and any influencer who has not replied is marked no reply.
      </div>
    );
  }
  const total_ms = windowMs + (run.extendedMs ?? 0);
  const end = Math.min(run.firstReplyAt + total_ms, run.createdAt + run.timers.hardMs);
  const left = Math.max(0, end - now);
  const clock = `${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, "0")}`;
  const canExtend = end < run.createdAt + run.timers.hardMs;
  return (
    <div className="notice running">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <strong>A summary will be sent to the managers in {left > 0 ? clock : "a moment"}.</strong>
          That is {mins} minutes after the first reply came in{run.extendedMs ? `, plus ${Math.round(run.extendedMs / 60000)} extra` : ""}. Any influencer who has not replied by then is marked no reply. We are working on it and right now we are negotiating with the influencers.
        </div>
        {canExtend && (
          <button
            className="btn small"
            disabled={busy}
            onClick={async () => { setBusy(true); await onExtend(); setBusy(false); }}
          >
            {busy ? "Extending…" : "Extend for 5 more minutes"}
          </button>
        )}
      </div>
      <div className="countdown">
        <div className="bar"><i style={{ width: `${Math.min(100, ((total_ms - left) / total_ms) * 100)}%` }} /></div>
      </div>
    </div>
  );
}

function LifecycleCard({ invites, mails }: { invites: InviteState[]; mails: MailRecord[] }) {
  const L = lifecycle(invites, mails);
  const o = L.byOutcome;
  const pct = (n: number) => `${Math.round((n / Math.max(L.offers, 1)) * 100)}%`;
  const rows: [Outcome, string][] = [
    ["standard", "good"], ["negotiated", "good"], ["counter_accepted", "good"], ["counter_settled", "good"],
    ["declined_after_counter", "bad"], ["declined", "bad"], ["opt_out", "bad"], ["escalated", "warn"],
  ];
  return (
    <div className="card lc">
      <h2>How the campaign went</h2>
      <div className="lcstep"><b>1. Offers emailed</b><span>{L.offers}</span></div>
      {o.missing_data > 0 && <div className="lcstep"><b>Not emailed: missing data in the sheet</b><span>{o.missing_data}</span></div>}
      <div className="lcstep"><b>2. Creators replied</b><span>{L.replied} ({pct(L.replied)})</span></div>
      {rows.filter(([k]) => o[k]).map(([k, tone]) => (
        <div className="lcrow" key={k}>
          <span>{OUTCOME_LABEL[k]}</span><b>{o[k]}</b><span className="muted small">{pct(o[k])}</span>
          <i className="lcbar"><s className={tone} style={{ width: pct(o[k]) }} /></i>
        </div>
      ))}
      <div className="lcstep"><b>3. No reply, so we reconnected</b><span>{L.reminded} email{L.reminded === 1 ? "" : "s"}</span></div>
      <p className="muted small lcnote">
        One reconnecting email each, the most the guidelines allow. {L.repliedAfterReminder} replied after it; {o.no_response} did not and were marked no response and not contacted again.
      </p>
      <div className="lcstep"><b>4. Onboarded</b><span>{L.onboarded} creators</span></div>
      <p className="muted small lcnote">
        Total agreed fees {inr(L.total)}, average {inr(L.average)}. At standard fees the same creators would cost {inr(L.atStandard)}, so negotiation within the approved range added {inr(L.extraVsStandard)}.
      </p>
    </div>
  );
}
