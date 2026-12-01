import { headers } from "next/headers";
import { cfg } from "@/lib/config";
import { gmailAccount, gmailConfigured } from "@/lib/gmail";
import { store } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function Connect({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const q = await searchParams;
  const [acct, err] = await Promise.all([gmailAccount(), store().get<{ message: string; at: number }>("gmail:error")]);
  const h = await headers();
  const origin = cfg.appUrl() || `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const redirect = `${origin}/api/auth/google/callback`;

  return (
    <div className="wrap page">
      <span className="eyebrow"><i /> Gmail</span>
      <h1 style={{ marginTop: 0 }}>Connect Gmail</h1>
      <p className="lede">Every offer, reminder, escalation and summary is sent from one Gmail account, and creators&apos; replies are read from its inbox.</p>

      {q.ok && <div className="notice"><strong>Connected.</strong> Offers can now go out.</div>}
      {q.error && <ul className="issues"><li><span className="code">GMAIL</span>{q.error}</li></ul>}

      <div className="grid2">
        <div className="card">
          <h2>Status</h2>
          {acct ? (
            <>
              <p style={{ marginTop: 0 }}><span className="badge CONFIRMED">CONNECTED</span> <b>{acct.email}</b></p>
              <p className="muted small">Emails are sent as {cfg.fromName()} &lt;{acct.email}&gt;. New replies are read from this inbox every few seconds while a campaign page is open, and every 5 minutes by the scheduler.</p>
              {err && <ul className="issues"><li><span className="code">LAST CHECK FAILED</span>{err.message}</li></ul>}
              <form action="/api/auth/google/disconnect" method="post" style={{ display: "inline-block", marginRight: 8 }}>
                <button className="btn ghost">Disconnect</button>
              </form>
              <a className="btn ghost" href="/api/auth/google">Reconnect</a>
            </>
          ) : (
            <>
              <p style={{ marginTop: 0 }}><span className="badge NO_RESPONSE">NOT CONNECTED</span></p>
              {gmailConfigured() ? (
                <a className="btn big" href="/api/auth/google">Sign in with Google</a>
              ) : (
                <ul className="issues"><li><span className="code">SETUP</span>GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not set on this deployment yet. See the steps on the right.</li></ul>
              )}
              <p className="muted small" style={{ marginTop: 14 }}>You will be asked to allow sending email and reading the inbox. Nothing else is touched, and the connection can be removed at any time.</p>
            </>
          )}
        </div>
        <div className="card">
          <h2>One-time Google setup</h2>
          <ol className="steps">
            <li>In <b>Google Cloud Console</b>, create a project and enable the <b>Gmail API</b>.</li>
            <li>Set up the <b>OAuth consent screen</b> (External) and add the Gmail address as a <b>test user</b>.</li>
            <li>Create an <b>OAuth client ID</b> of type Web application. Add this exact redirect URI: <code style={{ wordBreak: "break-all" }}>{redirect}</code></li>
            <li>Put the client ID and secret in <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code>, redeploy, then press Sign in with Google.</li>
          </ol>
          <p className="muted small" style={{ marginBottom: 0 }}>While the consent screen is in Testing, Google expires the connection after 7 days. Press Reconnect if sending stops.</p>
        </div>
      </div>
    </div>
  );
}
