import type { Timers } from "./types";

const min = 60_000;
const num = (v: string | undefined, d: number) => (v && Number.isFinite(+v) ? +v : d);

export const cfg = {
  // Every email goes through the connected Gmail. "simulate" exists only so automated tests never send mail.
  mailMode: (): "live" | "simulate" => (process.env.MAIL_MODE === "simulate" ? "simulate" : "live"),
  fromName: () => process.env.MAIL_FROM_NAME || "Glowleaf Creators",
  googleId: () => process.env.GOOGLE_CLIENT_ID || "",
  googleSecret: () => process.env.GOOGLE_CLIENT_SECRET || "",
  gmailAccount: () => process.env.GMAIL_ACCOUNT || "", // optional: only this Google account may connect
  geminiKey: () => process.env.GEMINI_API_KEY || "",
  geminiModel: () => process.env.GEMINI_MODEL || "gemini-3.5-flash",
  appUrl: () => process.env.APP_URL || "",
  timers: (): Timers => ({
    // One follow-up. Silence is counted from the first replies (the other side may reply late and all at once):
    // follow-up 1 minute after them, closed 1 minute after that. If nobody replies at all, the follow-up goes out
    // after the grace period. The hard deadline keeps the summary inside the owner's two hours.
    reminders: num(process.env.REMINDER_COUNT, 1),
    reminderGapMs: num(process.env.REMINDER_AFTER_MIN, 1) * min,
    cutoffGapMs: num(process.env.CUTOFF_AFTER_MIN, 1) * min,
    noReplyGraceMs: num(process.env.NO_REPLY_GRACE_MIN, 30) * min,
    hardMs: num(process.env.HARD_DEADLINE_MIN, 110) * min,
  }),
};

export const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
