import { after, NextResponse } from "next/server";
import { cfg } from "@/lib/config";
import { validationMail } from "@/lib/emails";
import { gmailAccount } from "@/lib/gmail";
import { sendMails } from "@/lib/mail";
import { parseWorkbook } from "@/lib/parse";
import { createRun, driveChain, getView } from "@/lib/run";

export const runtime = "nodejs";
export const maxDuration = 300; // the run keeps itself moving for a few minutes after the response

// POST multipart: file=<.xlsx>, optional name. Emails really go out from the connected Gmail.
export async function POST(req: Request) {
  if (cfg.mailMode() === "live" && !(await gmailAccount())) {
    return NextResponse.json({ ok: false, errors: [{ code: "GMAIL_NOT_CONNECTED", message: "Gmail is not connected yet, so no email can be sent. Open Connect Gmail and sign in first." }] }, { status: 409 });
  }
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ ok: false, errors: [{ code: "NO_FILE", message: "Send the Excel file as multipart form data, field name \"file\"." }] }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ ok: false, errors: [{ code: "NO_FILE", message: "No file was uploaded." }] }, { status: 400 });
  }
  if (file.size > 5_000_000) return NextResponse.json({ ok: false, errors: [{ code: "TOO_LARGE", message: "The file is larger than 5 MB." }] }, { status: 413 });
  const fileName = file.name || "roster.xlsx";

  const parsed = await parseWorkbook(Buffer.from(await file.arrayBuffer()));
  if (!parsed.ok) {
    // Tell the manager what is wrong. Nothing is ever sent to creators from here.
    const mail = validationMail(parsed.errors, fileName);
    const sent = parsed.managerEmails.length
      ? await sendMails("", cfg.mailMode(), parsed.managerEmails.map((to) => ({ to, ...mail, kind: "validation", inviteId: null })))
      : [];
    return NextResponse.json(
      {
        ok: false,
        errors: parsed.errors,
        warnings: parsed.warnings,
        managerNotified: sent.length ? sent.map((s) => ({ to: s.to, status: s.status })) : null,
        notification: mail,
      },
      { status: 422 },
    );
  }

  const name = typeof form.get("name") === "string" ? (form.get("name") as string) : "";
  const run = await createRun(parsed, { fileName, name, warnings: parsed.warnings });
  after(() => driveChain(run.id, cfg.appUrl() || new URL(req.url).origin)); // replies, follow-up and summaries, with no page open
  const view = await getView(run.id);
  return NextResponse.json({
    ok: true,
    runId: run.id,
    number: run.number,
    name: run.name,
    url: `/run/${run.id}`,
    outcomeUrl: `/api/runs/${run.id}/outcome`,
    mode: run.mode,
    total: run.total,
    done: view?.done ?? 0,
    summary: view?.summary?.lines ?? null,
    warnings: parsed.warnings,
  });
}
