import Link from "next/link";
import { inr } from "@/lib/config";
import { listCampaigns } from "@/lib/run";

export const dynamic = "force-dynamic";

const when = (t: number) => new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

export default async function Campaigns() {
  const items = await listCampaigns();
  return (
    <div className="wrap page">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end", marginBottom: 20 }}>
        <div>
          <span className="eyebrow"><i /> Campaigns</span>
          <h1 style={{ marginTop: 0 }}>Your campaigns</h1>
          <p className="lede" style={{ margin: 0 }}>Every sheet you run is saved as a campaign. Open one to see its whole lifecycle: offers, replies, negotiation, reconnecting emails, and the final results.</p>
        </div>
        <Link className="btn big" href="/campaigns/new">Run campaign</Link>
      </div>

      {items.length === 0 ? (
        <div className="card center" style={{ padding: 48 }}>
          <h2>No campaigns yet</h2>
          <p className="muted">Upload a creator sheet to run your first campaign.</p>
          <Link className="btn" href="/campaigns/new">Run campaign</Link>
        </div>
      ) : (
        <div className="clist">
          {items.map(({ run, done, confirmed, committed, noResponse, escalated, missingData }) => (
            <Link key={run.id} href={`/run/${run.id}`} className="ccard">
              <span className="cnum">#{run.number}</span>
              <div className="cmain">
                <b>{run.name}</b>
                <span className="muted small">{when(run.createdAt)} · {run.total} creators · {run.fileName}</span>
              </div>
              <span className="badge mode">LIVE</span>
              <div className="cstats">
                <span><b>{confirmed}</b> onboarded</span>
                <span><b>{inr(committed)}</b> committed</span>
                <span><b>{noResponse}</b> no reply</span>
                <span><b>{escalated}</b> need review</span>
                <span><b>{missingData}</b> missing data</span>
              </div>
              <span className={`cprog ${done === run.total ? "done" : ""}`}>{done === run.total ? "Complete" : `${done}/${run.total} dealt with`}</span>
              <span className="cgo">Open lifecycle →</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
