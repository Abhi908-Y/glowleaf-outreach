import { NextResponse } from "next/server";
import { disconnectGmail } from "@/lib/gmail";

export const runtime = "nodejs";

export async function POST(req: Request) {
  await disconnectGmail();
  return NextResponse.redirect(new URL("/connect", req.url), 303);
}
