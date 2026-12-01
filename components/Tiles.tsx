"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArtClock, ArtCreators, ArtDeal, ArtFlag, ArtInbox, ArtSheet } from "./Art";

const TILES = [
  {
    cls: "b1", n: "01", chip: "Upload", title: "Upload one sheet. Offers go out in minutes.", Art: ArtSheet, bg: "linear-gradient(160deg,#3f8f9b,#5db0b6)",
    steps: [
      "Drop in your roster: a Creators sheet and an Invitations sheet.",
      "Every row is checked. A missing sheet, an unknown creator, a creator with no email or an invitation with no manager email stops everything.",
      "If something is wrong, the manager is told exactly what, and nothing is sent to any creator.",
      "Otherwise each creator gets an offer at their standard fee.",
    ],
  },
  {
    cls: "b2", n: "02", chip: "Offer", title: "An offer for every creator", Art: ArtInbox, bg: "linear-gradient(160deg,#7c5ce0,#9b7df0)",
    steps: [
      "Subject starts with the invite ID, like [INV-001], so every thread is easy to find.",
      "The email states the campaign, deliverables, deadline and the standard fee on file.",
      "The approved maximum is never mentioned.",
    ],
  },
  {
    cls: "b3", n: "03", chip: "Negotiate", title: "Negotiate the best deals", Art: ArtDeal, bg: "linear-gradient(160deg,#6a4fd0,#8a6ce6)",
    steps: [
      "Ask at or below the approved maximum: agreed at that fee.",
      "Ask above it: one counter at the maximum. If they accept, it's a deal.",
      "Still want more: a polite no. Never above the maximum, whatever the creator says about their audience or other offers.",
    ],
  },
  {
    cls: "b4", n: "04", chip: "Reply", title: "No one-to-one negotiations", Art: ArtCreators, bg: "linear-gradient(160deg,#7a58d6,#9e84ee)",
    steps: [
      "Replies are read in the creator's own words: yes, a counter, no, unclear, or \"please stop emailing me\".",
      "Unclear: asked once to clarify, then treated as a no.",
      "Silent: up to two quick follow-ups, then marked no response.",
      "Asked not to be emailed: never emailed again.",
    ],
  },
  {
    cls: "b5", n: "05", chip: "Escalate", title: "You only handle the exceptions", Art: ArtFlag, bg: "linear-gradient(160deg,#c9694a,#d98a5c)",
    steps: [
      "If a creator asks for exclusivity or the right to reuse their content in ads, Glowleaf neither agrees nor refuses.",
      "You get a separate email for each one, subject ESCALATION [INV-004], with exactly what they asked.",
      "The creator is only told you'll get back to them.",
    ],
  },
  {
    cls: "b6", n: "06", chip: "Close", title: "Close campaigns within hours", Art: ArtClock, bg: "linear-gradient(160deg,#3f9558,#5fb575)",
    steps: [
      "When every invitation is dealt with, you get one email: Creator outreach summary.",
      "One line per invitation, like INV-001 | CONFIRMED | 12000.",
      "Download the same result as an Excel file, with every email sent and received.",
    ],
  },
];

export default function Tiles() {
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const t = open === null ? null : TILES[open];

  return (
    <>
      <div className="bento">
        {TILES.map(({ cls, n, chip, title, Art }, i) => (
          <article key={cls} className={`tile ${cls}`}>
            <span className="chip"><b>{n}</b>{chip}</span>
            <h3>{title}</h3>
            <button className="watch" onClick={() => setOpen(i)}><span>▶</span> See how</button>
            <div className="art"><Art /></div>
          </article>
        ))}
      </div>

      {t && (
        <div className="modal-back" onClick={() => setOpen(null)} role="dialog" aria-modal="true" aria-label={t.title}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="mhead" style={{ background: t.bg }}>
              <button className="close" onClick={() => setOpen(null)} aria-label="Close">×</button>
              <span className="tile chip" style={{ display: "inline-flex", background: "rgba(255,255,255,.2)", minHeight: 0, padding: "3px 12px 3px 4px", borderRadius: 999, boxShadow: "none", flexDirection: "row", gap: 8 }}>
                <b style={{ background: "#fff", color: "#1d1028", borderRadius: "50%", width: 24, height: 24, display: "grid", placeItems: "center", fontSize: 11 }}>{t.n}</b>{t.chip}
              </span>
              <h3>{t.title}</h3>
              <div className="art"><t.Art /></div>
            </div>
            <div className="mbody">
              <ol>{t.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
              <div className="row">
                <Link className="btn" href="/campaigns/new">Run a campaign →</Link>
                <button className="btn ghost" onClick={() => setOpen(null)}>Close</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
