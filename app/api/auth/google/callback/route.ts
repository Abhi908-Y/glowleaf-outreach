import { NextResponse } from "next/server";
import { cfg } from "@/lib/config";
import { connectWithCode } from "@/lib/gmail";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = (q: string) => NextResponse.redirect(new URL(`/connect?${q}`, req.url));
  const cookieState = req.headers.get("cookie")?.match(/(?:^|; )g_state=([a-f0-9]+)/)?.[1];
  const code = url.searchParams.get("code");
  if (url.searchParams.get("error")) return back("error=" + encodeURIComponent(`Google said: ${url.searchParams.get("error")}`));
  if (!code || !cookieState || cookieState !== url.searchParams.get("state")) return back("error=" + encodeURIComponent("The sign-in session expired. Please try again."));
  try {
    await connectWithCode(code, `${cfg.appUrl() || url.origin}/api/auth/google/callback`);
    const res = back("ok=1");
    res.cookies.delete("g_state");
    return res;
  } catch (e) {
    return back("error=" + encodeURIComponent(e instanceof Error ? e.message : "Could not connect Gmail."));
  }
}
