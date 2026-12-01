# Glowleaf Creator Outreach

Upload an Excel roster. Each creator gets a real email with an offer at their standard fee, their replies are read from Gmail
and handled within the approved maximum, silent creators get one follow-up, and each manager gets one summary of their own creators plus an Excel
result. There is no demo mode: every email is real.

## How it works

| Component | Tech | Role |
|---|---|---|
| App + API | Next.js on Vercel | Upload page, dashboard, `/api/upload`, `/api/sweep`, Gmail sign-in |
| Validator | `lib/parse.ts` | Missing sheet or column, unknown creator, no creator email, no manager email. A gap in the campaign name, deliverables, deadline or fees only flags that influencer as "Missing data" (not emailed). On failure the manager is emailed and nothing goes to creators |
| Rules engine | `lib/rules.ts` (no AI) | Decides every fee and send. Never above `max_fee`. One counter, one clarification, one follow-up, opt-out, escalation |
| AI | Gemini Flash (`GEMINI_MODEL`) | Reads a reply into `{intent, fee, exclusivity, ad rights, other terms, opt-out}` and writes the offer's opening lines. A fee it returns must literally appear in the reply, otherwise the reply is treated as unclear |
| Mail | Gmail API (`lib/gmail.ts`) | One connected Google account sends every email. Replies are read by polling its inbox and matched to the invitation by Gmail thread, then by `[INV-xxx]` in the subject plus the sender address |
| Storage | Neon Postgres (`DATABASE_URL`) | One JSON row per invitation, per email, per run, plus the Gmail connection. In-memory if unset |
| Scheduler | GitHub Actions (`sweep.yml`) | Backup: every 5 minutes calls `/api/sweep`: read replies, reminders, cut-offs, summaries. A campaign page that is open also does this every few seconds |
| Output | Dashboard + `/api/runs/<id>/outcome` | Excel with `Summary`, `Totals`, `Onboarded creators`, `Outbox`, `Escalations` sheets |

## Input and output

Input: `.xlsx` with sheets `Creators` (creator_id, name, email, niche, standard_fee, max_fee) and `Invitations` (invite_id,
creator_id, campaign, deliverables, post_deadline, manager_email). Template: `/api/template`.

An optional third sheet `Replies` (invite_id, reply_text) is processed straight away. Real replies arrive by email.

Script access:

```
POST /api/upload   multipart  file=<.xlsx>   [name=<campaign name>]
 200 {ok, runId, url, outcomeUrl, mode, total, done, summary: ["INV-001 | CONFIRMED | 12000", ...] | null}
 409 {ok:false, errors:[{code:"GMAIL_NOT_CONNECTED"}]}   nothing is sent
 422 {ok:false, errors:[{code, message, sheet, row}], managerNotified, notification}
GET  /api/runs/<id>           run state (also reads new replies and advances timers)
GET  /api/runs/<id>/outcome   Excel result
```

Summary lines are `INV-001 | CONFIRMED | 12000`, `INV-002 | DECLINED | -`, `INV-003 | NO_RESPONSE | -`, `INV-004 | ESCALATED | -`.

## Rules as built

- Standard fee is offered. The approved maximum is never in the offer email.
- Ask at or below the maximum: agreed at that fee. Above it: one counter at the maximum; accepted means confirmed, otherwise a polite no.
- Exclusivity, ad reuse, or any other non-money term: not agreed, not refused. `ESCALATION [INV-xxx]` goes to the manager (shown as "under review").
- Unclear: one clarification, then treated as a no.
- **One 5-minute countdown, started by the first reply** (`WINDOW_MIN`), because the replying side may be late and answer all at once. Replies are handled within seconds. Anyone silent gets **one follow-up** halfway (`REMINDER_COUNT`, at least `REMINDER_AFTER_MIN` after our last email to them). When the countdown ends, anyone still silent is marked `NO_RESPONSE` and never contacted again, and each manager is emailed their summary (sooner if all of that manager's creators are settled). The dashboard shows the countdown and an **Extend for 5 more minutes** button. If nobody replies at all, the countdown starts `NO_REPLY_GRACE_MIN` (30) after upload, and `HARD_DEADLINE_MIN` (110) is a cap no extension can pass, so every summary lands inside the owner's two hours.
- "Don't email me again": declined, nothing more sent, not even a thank-you.
- Every creator email subject starts `[INV-xxx]`. The summary subject is `Creator outreach summary`.
- Escalations go to the manager on that invitation's row. Each manager gets one summary with only their own creators' lines, sent as soon as all of those are dealt with (several creators can share a manager). The results Excel has a `By manager` sheet.

## Connect Gmail (one time)

1. Google Cloud Console: create a project and enable the **Gmail API**.
2. OAuth consent screen: External, add the sending Gmail address as a **test user**.
3. Credentials: **OAuth client ID**, Web application, with the authorised redirect URI `https://YOUR-APP/api/auth/google/callback` (and `http://localhost:3100/api/auth/google/callback` for local use).
4. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then open **/connect** and press *Sign in with Google*.

Scopes: `gmail.send` and `gmail.readonly`. The `/connect` page shows the redirect URI to paste, the connected address, and the last inbox-check error. While the consent screen is in Testing, Google expires the connection every 7 days, so press Reconnect if sending stops. Set `GMAIL_ACCOUNT` to lock sign-in to one address.

## Run locally

```
npm install
cp .env.example .env.local
npm run dev
npm test        # tests never send mail (MAIL_MODE=simulate is set in vitest.config.mts)
```

## Deploy

1. Push to GitHub and import the repo in Vercel.
2. Add **Neon** from Vercel Storage (sets `DATABASE_URL`). Without it the Gmail connection and all campaigns vanish on restart.
3. Env vars: `GEMINI_API_KEY`, `GEMINI_MODEL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `CRON_SECRET`, `APP_URL`.
4. GitHub secrets `APP_URL` and `CRON_SECRET` for the sweep workflow.
5. Open `/connect` on the deployed site and sign in with Google.

## Limits

- Gmail sends at most about 500 emails a day from a free account (2,000 from Workspace).
- Replies are found by polling, so there is a delay of up to a few seconds (page open) or 5 minutes (scheduler only). GitHub cron can run late.
- Bounced emails (wrong address) are ignored, not reported.
- No login: anyone who can open the site can upload a sheet (which sends email from the connected Gmail) and see campaigns. Add auth before real use.

## Pages

- `/` landing page, upload and the "how it works" tiles.
- `/campaigns/new` **Run campaign**: name and sheet. A confirmation appears before real email is sent.
- `/campaigns` saved campaigns, newest first. `/run/<id>` the lifecycle: Overview, Outreach, Replies received, Deals, Summary, downloads.
- `/connect` Gmail connection.

## Gemini

- `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`, default `gemini-3.5-flash`; `gemini-3.8-flash` is verified to work). `.env.local` is git-ignored.
- Gemini reads replies in any wording and writes each offer's friendly opening lines. It never sets a fee: any amount it reports must literally appear in the reply, otherwise the reply is treated as unclear. The cap is enforced in code.
- Opt-in check against the real API: `RUN_GEMINI=1 npx vitest run tests/gemini.live.test.ts`.
- Time budget: one upload spends about 10 seconds on Gemini for opening lines and 10 seconds on sheet replies, then falls back to the template opener and keyword reader, so a 100-creator upload stays under Vercel's 60 second limit.
