import Link from "next/link";
import { ArtClock, ArtDeal, ArtInbox, HeroScene } from "@/components/Art";
import Tiles from "@/components/Tiles";
import UploadForm from "@/components/UploadForm";

export const dynamic = "force-dynamic";

const FITS = [
  { ico: "X", c: "#3f9558", t: "Excel in, Excel out", p: "Upload your roster as .xlsx and download the outcome as .xlsx." },
  { ico: "@", c: "#7c5ce0", t: "Real email", p: "Offers go out from your own Gmail and replies are read from it." },
  { ico: "AI", c: "#e0568f", t: "Replies read by Gemini", p: "Creators write in their own words. Gemini reads them; fixed rules decide." },
  { ico: "{ }", c: "#c9694a", t: "Script-friendly", p: "POST a sheet to /api/upload and get the summary lines back as JSON." },
];
const GUARDS = [
  { ico: "₹", c: "#c9a62b", t: "A hard fee cap", p: "No deal is ever agreed above a creator's approved maximum." },
  { ico: "•••", c: "#5a4fc7", t: "Your maximum stays private", p: "Offers show the standard fee only. The cap is never revealed." },
  { ico: "✓", c: "#3f9558", t: "Opt-outs honoured", p: "Anyone who asks to stop is never emailed again, not even a thank-you." },
  { ico: "!", c: "#d6397d", t: "You make the exceptions", p: "Anything the brief doesn't cover is escalated to you, never decided for you." },
];

export default function Home() {
  return (
    <>
      <section className="sunset">
        <div className="cloud" style={{ left: "-8%", top: "16%", width: "36%", height: 90 }} />
        <div className="cloud" style={{ right: "-6%", top: "12%", width: "30%", height: 70 }} />
        <div className="cloud" style={{ left: "30%", top: "30%", width: "24%", height: 54, opacity: 0.45 }} />
        <div className="art"><HeroScene /></div>
        <div className="inner">
          <div>
            <span className="pilltag"><i /> Creator outreach on autopilot</span>
            <h1>Launch new <em>campaigns</em> in hours, not days.</h1>
          </div>
          <div className="side-copy">
            <p>Glowleaf offers every creator their standard fee, handles the replies within your approved maximum, and tells you only what needs a decision.</p>
            <div className="row">
              <a className="btn white big" href="#upload">Upload a roster →</a>
              <Link className="btn big" href="/connect">Connect Gmail →</Link>
            </div>
          </div>
        </div>
      </section>

      <div className="wrap">
        <div className="notice" style={{ marginTop: 28 }}>
          <strong>This is a real tool.</strong>
          Real emails are sent to the creators in your file from the connected Gmail, and their replies are read and acted on automatically. Check the emails in your sheet before you upload.
        </div>

        <section className="block center">
          <span className="eyebrow"><i /> The result</span>
          <h2 className="section-title">Built so every campaign <span className="hl">closes in a day.</span></h2>
          <p className="section-sub">From nine days of one-to-one emails to a single upload.</p>
          <div className="stories" style={{ textAlign: "left" }}>
            <div className="story s1"><div className="num">9 → 1</div><div className="lab">days to lock a campaign</div><Link className="pill" href="/campaigns/new">Run one →</Link><div className="art"><ArtClock /></div></div>
            <div className="story s2"><div className="num">0</div><div className="lab">deals above the approved maximum</div><Link className="pill" href="/#how">See the rules →</Link><div className="art"><ArtDeal /></div></div>
            <div className="story s3"><div className="num">1</div><div className="lab">summary email, every creator accounted for</div><Link className="pill" href="/campaigns">See campaigns →</Link><div className="art"><ArtInbox /></div></div>
          </div>
          <div className="zigzag" />
        </section>

        <section className="block center" id="how">
          <span className="eyebrow"><i /> How it runs</span>
          <h2 className="section-title">Six jobs, <span className="hl">one workspace.</span></h2>
          <p className="section-sub">Tap a card and see how it works.</p>
          <div style={{ textAlign: "left" }}><Tiles /></div>
        </section>

        <section className="block center">
          <span className="eyebrow"><i /> Fits your workflow</span>
          <h2 className="section-title">Glowleaf fits your workflow, <span className="hl">not the other way around.</span></h2>
          <div className="cards4" style={{ textAlign: "left", marginTop: 28 }}>
            {FITS.map((f) => <div className="mini" key={f.t}><div className="ico" style={{ background: f.c }}>{f.ico}</div><h3>{f.t}</h3><p>{f.p}</p></div>)}
          </div>
        </section>

        <section className="block" id="upload">
          <div className="center">
            <span className="eyebrow"><i /> Get started</span>
            <h2 className="section-title">Upload your <span className="hl">roster.</span></h2>
          </div>
          <div className="grid2" style={{ marginTop: 20 }}>
            <div className="card">
              <h2>Upload and send offers</h2>
              <UploadForm />
              <p className="muted small" style={{ marginTop: 14 }}>
                Excel with a <b>Creators</b> sheet and an <b>Invitations</b> sheet. <a href="/api/template">Download the template</a>.
              </p>
            </div>
            <div className="card">
              <h2>What happens next</h2>
              <ol className="steps">
                <li>The file is checked. If anything is wrong, the manager is told exactly what, and nothing is sent.</li>
                <li>Each creator receives an offer at their standard fee.</li>
                <li>Replies are read. Asks up to the approved maximum are agreed; above it, one counter at the maximum, then a polite no.</li>
                <li>Exclusivity or ad-reuse requests go to the manager as <code>ESCALATION [INV-xxx]</code>.</li>
                <li>One <code>Creator outreach summary</code> email when everyone is dealt with, plus a downloadable Excel outcome.</li>
              </ol>
            </div>
          </div>
        </section>

        <section className="block center">
          <span className="eyebrow"><i /> Guardrails</span>
          <h2 className="section-title">Your budget, <span className="hl">handled with care.</span></h2>
          <p className="section-sub">Built for brand managers who answer for every fee.</p>
          <div className="cards4" style={{ textAlign: "left" }}>
            {GUARDS.map((f) => <div className="mini" key={f.t}><div className="ico" style={{ background: f.c }}>{f.ico}</div><h3>{f.t}</h3><p>{f.p}</p></div>)}
          </div>
        </section>

        <section className="cta">
          <h2>Ready to close your next <em>campaign in a day?</em></h2>
          <div className="row">
            <a className="btn white big" href="#upload">Upload a roster →</a>
            <Link className="btn big" href="/connect">Connect Gmail →</Link>
          </div>
        </section>
      </div>
    </>
  );
}
