import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { cfg } from "@/lib/config";
import { authUrl, gmailConfigured } from "@/lib/gmail";

export const runtime = "nodejs";

const redirectUri = (req: Request) => `${cfg.appUrl() || new URL(req.url).origin}/api/auth/google/callback`;

// Starts "Sign in with Google" for the mailbox that will send and receive every email.
export async function GET(req: Request) {
  if (!gmailConfigured()) return NextResponse.redirect(new URL("/connect?error=" + encodeURIComponent("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not set on this deployment."), req.url));
  const state = randomBytes(16).toString("hex");
  const res = NextResponse.redirect(authUrl(redirectUri(req), state));
  res.cookies.set("g_state", state, { httpOnly: true, sameSite: "lax", secure: new URL(req.url).protocol === "https:", maxAge: 600, path: "/" });
  return res;
}
