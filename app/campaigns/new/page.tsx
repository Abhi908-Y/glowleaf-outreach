import Link from "next/link";
import UploadForm from "@/components/UploadForm";

export const dynamic = "force-dynamic";

export default function RunCampaign() {
  return (
    <div className="wrap page">
      <span className="eyebrow"><i /> Run campaign</span>
      <h1 style={{ marginTop: 0 }}>Run a campaign</h1>
      <p className="lede">Name it, upload your creator sheet, and go. It is saved under <Link href="/campaigns">Campaigns</Link> so you can come back to it.</p>
      <div className="grid2">
        <div className="card">
          <h2>Campaign details</h2>
          <UploadForm />
        </div>
        <div className="card">
          <h2>The sheet</h2>
          <p className="muted" style={{ marginTop: 0 }}>An Excel file with two sheets:</p>
          <ul className="steps" style={{ marginTop: 0 }}>
            <li><b>Creators</b>: creator_id, name, email, niche, standard_fee, max_fee</li>
            <li><b>Invitations</b>: invite_id, creator_id, campaign, deliverables, post_deadline, manager_email</li>
          </ul>
          <p className="small" style={{ marginBottom: 6 }}><a href="/api/template">Download the template</a> · <a href="/Glowleaf_Input_100_Influencers.xlsx">100-influencer sample sheet</a> <span className="muted">(placeholder emails: replace them with real addresses first)</span></p>
          <p className="muted small" style={{ margin: 0 }}>If anything in the sheet is wrong, you are told exactly what and nothing is sent to any creator.</p>
        </div>
      </div>
    </div>
  );
}
