"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

interface Issue { code: string; message: string; sheet?: string; row?: number }
interface Rejected { errors: Issue[]; warnings?: Issue[]; managerNotified?: { to: string; status: string }[] | null; notification?: { subject: string } }

export default function UploadForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [rejected, setRejected] = useState<Rejected | null>(null);

  async function send(form: FormData) {
    setBusy(true);
    setRejected(null);
    try {
      const res = await fetch("/api/upload", { method: "POST", body: form });
      const j = await res.json();
      if (j.ok) router.push(j.url);
      else setRejected(j);
    } catch {
      setRejected({ errors: [{ code: "NETWORK", message: "Could not reach the server. Please try again." }] });
    }
    setBusy(false);
  }

  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const file = fd.get("file") as File | null;
          if (!file?.size) {
            setRejected({ errors: [{ code: "NO_FILE", message: "Choose an Excel (.xlsx) file first." }] });
            return;
          }
          // Real email cannot be taken back, so ask once.
          if (!window.confirm(`This sends real emails to every creator in "${file.name}" right now. Continue?`)) return;
          send(fd);
        }}
      >
        <label className="field">
          Campaign name
          <input type="text" name="name" maxLength={80} placeholder="e.g. Glow Serum Launch" />
        </label>
        <label className="field">
          Creator sheet (.xlsx)
          <input type="file" name="file" accept=".xlsx" />
        </label>
        <button className="btn" disabled={busy} style={{ marginTop: 14 }}>{busy ? "Sending offers…" : "Upload and send offers"}</button>
        {busy && <p className="muted small">Checking the sheet and emailing every creator. This can take up to a minute for a large roster.</p>}
      </form>

      {rejected && (
        <>
          <ul className="issues">
            {rejected.errors.map((e, i) => (
              <li key={i}>
                <span className="code">{e.code}</span>
                {e.sheet && <b>{e.sheet}{e.row ? `, row ${e.row}` : ""}: </b>}
                {e.message}
              </li>
            ))}
          </ul>
          {!["NO_FILE", "GMAIL_NOT_CONNECTED"].includes(rejected.errors[0]?.code) && (
            <p className="muted small">
              Nothing was sent to any creator.{" "}
              {rejected.managerNotified?.length
                ? `The manager (${rejected.managerNotified.map((m) => m.to).join(", ")}) has been emailed what is wrong.`
                : "No valid manager email was found in the file, so no notification could be sent."}
            </p>
          )}
        </>
      )}
    </div>
  );
}
