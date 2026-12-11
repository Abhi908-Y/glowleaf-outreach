// Gmail over its REST API: one connected mailbox sends every email and receives every reply.
// Google sign-in (OAuth) stores a refresh token; replies are found by polling the inbox.
import { cfg } from "./config";
import { store } from "./store";
import { mapLimit } from "./util";

const SCOPES = ["https://www.googleapis.com/auth/gmail.send", "https://www.googleapis.com/auth/gmail.readonly"];
const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";
const ACCOUNT_KEY = "gmail:account";
const OUTBOUND_HEADER = "X-Glowleaf-Outbound";

export interface Account { email: string; refreshToken: string; connectedAt: number }
export interface Inbound { id: string; threadId: string; from: string; subject: string; text: string; at: number }

export const gmailAccount = () => store().get<Account>(ACCOUNT_KEY);
export const gmailConfigured = () => Boolean(cfg.googleId() && cfg.googleSecret());
export const disconnectGmail = () => store().put(ACCOUNT_KEY, null);

export function authUrl(redirectUri: string, state: string) {
  const q = new URLSearchParams({
    client_id: cfg.googleId(), redirect_uri: redirectUri, response_type: "code", scope: SCOPES.join(" "),
    access_type: "offline", prompt: "consent", state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

async function tokenCall(body: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: cfg.googleId(), client_secret: cfg.googleSecret(), ...body }),
    signal: AbortSignal.timeout(15_000),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error === "invalid_grant" ? "Gmail connection expired or was revoked. Connect Gmail again." : `Google sign-in failed: ${j.error_description || j.error || res.status}`);
  return j as { access_token: string; refresh_token?: string; expires_in: number };
}

// Called by the OAuth callback: swaps the code for tokens and remembers the mailbox.
export async function connectWithCode(code: string, redirectUri: string): Promise<Account> {
  const t = await tokenCall({ code, redirect_uri: redirectUri, grant_type: "authorization_code" });
  if (!t.refresh_token) throw new Error("Google did not return a refresh token. Remove Glowleaf from your Google account's third-party access, then connect again.");
  const p = await fetch(`${GMAIL}/profile`, { headers: { authorization: `Bearer ${t.access_token}` }, signal: AbortSignal.timeout(15_000) }).then((r) => r.json());
  if (!p.emailAddress) throw new Error("Could not read the Gmail address that signed in.");
  const allowed = cfg.gmailAccount();
  if (allowed && allowed.toLowerCase() !== p.emailAddress.toLowerCase()) throw new Error(`This deployment only sends from ${allowed}. You signed in as ${p.emailAddress}.`);
  const acct: Account = { email: p.emailAddress, refreshToken: t.refresh_token, connectedAt: Date.now() };
  await store().put(ACCOUNT_KEY, acct);
  return acct;
}

let cached: { token: string; exp: number } | null = null;
async function accessToken() {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const acct = await gmailAccount();
  if (!acct) throw new Error("Gmail is not connected. Connect it on the Connect Gmail page first.");
  const t = await tokenCall({ refresh_token: acct.refreshToken, grant_type: "refresh_token" });
  cached = { token: t.access_token, exp: Date.now() + t.expires_in * 1000 };
  return cached.token;
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${GMAIL}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${await accessToken()}`, "content-type": "application/json" },
    signal: AbortSignal.timeout(20_000),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Gmail ${res.status}: ${j?.error?.message ?? "request failed"}`);
  return j as T;
}

const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim();
const mimeWord = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString("base64")}?=`);

// `thread` makes the email a reply inside an existing Gmail conversation (Gmail needs the threadId, the same subject and
// In-Reply-To/References). Without it the email starts a new conversation and returns the Message-ID Gmail gave it.
export async function sendGmail(
  m: { to: string; subject: string; text: string; thread?: { threadId: string; messageId?: string } },
): Promise<{ id: string; threadId: string; messageId?: string }> {
  const acct = await gmailAccount();
  if (!acct) throw new Error("Gmail is not connected. Connect it on the Connect Gmail page first.");
  const mid = m.thread?.messageId;
  const raw = [
    `From: ${mimeWord(cfg.fromName())} <${acct.email}>`,
    `To: ${oneLine(m.to)}`,
    `Subject: ${mimeWord(oneLine(m.subject))}`,
    ...(mid ? [`In-Reply-To: ${mid}`, `References: ${mid}`] : []),
    `${OUTBOUND_HEADER}: 1`, // lets the inbox reader tell our own mail from a reply sent from this same mailbox
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(m.text, "utf8").toString("base64").replace(/(.{76})/g, "$1\r\n"),
  ].join("\r\n");
  const sent = await api<{ id: string; threadId: string }>(`/messages/send`, {
    method: "POST", body: JSON.stringify({ raw: Buffer.from(raw).toString("base64url"), ...(m.thread ? { threadId: m.thread.threadId } : {}) }),
  });
  if (m.thread) return sent;
  // Gmail replaces the Message-ID we would set, so read back the real one: later emails in this thread must point at it.
  const meta = await api<{ payload?: { headers?: { name: string; value: string }[] } }>(`/messages/${sent.id}?format=metadata&metadataHeaders=Message-ID`).catch(() => null);
  const messageId = meta?.payload?.headers?.find((h) => h.name.toLowerCase() === "message-id")?.value;
  return { ...sent, messageId };
}

interface Part { mimeType?: string; body?: { data?: string }; parts?: Part[] }
const decode = (d?: string) => (d ? Buffer.from(d, "base64url").toString("utf8") : "");
function bodyText(p: Part, mime: string): string {
  if (p.mimeType === mime && p.body?.data) return decode(p.body.data);
  for (const c of p.parts ?? []) { const t = bodyText(c, mime); if (t) return t; }
  return "";
}
const htmlToText = (h: string) => h.replace(/<br\s*\/?>|<\/p>|<\/div>/gi, "\n").replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'");

// Unseen inbox messages that arrived after `sinceMs` (when the oldest open campaign started), so old mail is never read.
// Each message is handed out once, ever. Mail sent from this mailbox is included on purpose: a test script may reply as
// a creator from the connected account itself. Only the mail Glowleaf sent (marked with a header) is left out.
export async function fetchInbound(sinceMs: number): Promise<Inbound[]> {
  // Spam too: Gmail files replies from new or unusual senders there, and "in:inbox" never shows them.
  const q = encodeURIComponent(`{in:inbox in:spam} after:${Math.floor(sinceMs / 1000)}`);
  const list = await api<{ messages?: { id: string }[] }>(`/messages?q=${q}&includeSpamTrash=true&maxResults=100`);
  const fresh: string[] = [];
  for (const { id } of list.messages ?? []) if (await store().claim(`gmail:seen:${id}`)) fresh.push(id);
  const all = await mapLimit(fresh, 8, async (id): Promise<Inbound | null> => {
    const m = await api<{ threadId: string; internalDate?: string; payload: Part & { headers: { name: string; value: string }[] } }>(`/messages/${id}?format=full`);
    const h = (n: string) => m.payload.headers.find((x) => x.name.toLowerCase() === n)?.value ?? "";
    if (h(OUTBOUND_HEADER.toLowerCase())) return null; // our own offer, reminder, confirmation or summary
    const from = h("from");
    const text = (bodyText(m.payload, "text/plain") || htmlToText(bodyText(m.payload, "text/html")) || decode(m.payload.body?.data)).trim();
    return {
      id, threadId: m.threadId, subject: h("subject"), text,
      from: (from.match(/<([^>]+)>/)?.[1] ?? from).trim().toLowerCase(),
      at: Number(m.internalDate) || Date.now(),
    };
  });
  return all.filter((x): x is Inbound => x !== null);
}
