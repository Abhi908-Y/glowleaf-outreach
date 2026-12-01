"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { lifecycle, OUTCOME_LABEL, type Outcome } from "@/lib/lifecycle";
import type { InviteState, MailRecord, Run, Status } from "@/lib/types";

interface View { run: Run; invites: InviteState[]; mails: MailRecord[]; summary: { lines: string[]; to: string[]; mailStatus?: string } | null; done: number; total: number }
type Tab = "overview" | "sent" | "replies" | "deals" | "summary";

const STATUSES: Status[] = ["CONFIRMED", "DECLINED", "NO_RESPONSE", "ESCALATED", "OFFERED"];
const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const time = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const label = (s: string) => (s === "ESCALATED" ? "UNDER REVIEW" : s.replace("_", " "));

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
  const counts = Object.fromEntries(STATUSES.map((s) => [s, invites.filter((i) => i.status === s).length]));
  const campaigns = [...new Set(invites.map((i) => i.campaign))].join(", ");
  const byId = new Map(invites.map((i) => [i.inviteId, i]));

  const nav: { key: Tab; name: string; n?: number }[] = [
    { key: "overview", name: "Overview", n: v.total },
    { key: "sent", name: "Outreach", n: sent.length },
    { key: "replies", name: "Replies received", n: replies.length },
    { key: "deals", name: "Deals", n: counts.CONFIRMED },
    { key: "summary", name: "Summary", n: summary ? 1 : 0 },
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
          <div className="notice">
            <strong>Live:</strong> these emails went to the creators&apos; real inboxes. Their replies are read from Gmail automatically (this page refreshes by itself), and anyone who stays silent gets one reminder, then is closed as no response.
          </div>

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
                {STATUSES.filter((s) => counts[s]).map((s) => (
                  <div className="stat" key={s}><b>{counts[s]}</b><span className={`badge ${s}`}>{label(s)}</span></div>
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
                    <span className="small">{inr(i.creator.standardFee)} <span className="muted">(max {inr(i.creator.maxFee)})</span></span>
                    <span>
                      <span className={`badge ${i.status}`}>{label(i.status)}</span>
                      {i.status === "CONFIRMED" && i.agreedFee !== null && <b> {inr(i.agreedFee)}</b>}
                    </span>
                    <span className="muted small">{i.lastEvent}</span>
                  </summary>
                  <div className="thread">
                    {i.escalationReason && <div className="msg mgr"><div className="meta">Needs the manager</div>{i.escalationReason}</div>}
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
                      {inv && <span className={`badge ${inv.status}`}>{label(inv.status)}</span>}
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

          {tab === "deals" && (
            <>
              <h2>Deals</h2>
              <p className="muted">
                {inr(invites.reduce((s, i) => s + (i.status === "CONFIRMED" ? i.agreedFee ?? 0 : 0), 0))} committed across {counts.CONFIRMED} confirmed creator{counts.CONFIRMED === 1 ? "" : "s"}.
              </p>
              <div className="board">
                {(["CONFIRMED", "ESCALATED", "OFFERED", "DECLINED", "NO_RESPONSE"] as Status[]).map((s) => (
                  <div className="col" key={s}>
                    <h3><span className={`badge ${s}`}>{s === "OFFERED" ? "WAITING" : label(s)}</span><span className="muted">{counts[s]}</span></h3>
                    {invites.filter((i) => i.status === s).map((i) => (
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
              <h2>Creator outreach summary</h2>
              {summary ? (
                <div className="card">
                  <pre className="mono">{summary.lines.join("\n")}</pre>
                  <p className="muted small" style={{ margin: 0 }}>
                    Emailed once to {summary.to.join(", ")}
                    {summary.mailStatus === "failed" ? " (sending failed, see the outbox in the download)" : ""}.
                  </p>
                </div>
              ) : <p className="muted">Not ready: waiting on {v.total - v.done} creator{v.total - v.done === 1 ? "" : "s"}. It is emailed once everyone is dealt with.</p>}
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
