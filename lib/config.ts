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
    // From the upload: wait 5 minutes for replies, send the silent one follow-up, wait 5 more, then mark them NO_RESPONSE
    // and email each manager. The hard limit keeps everything inside the owner's two hours.
    reminders: num(process.env.REMINDER_COUNT, 1),
    reminderGapMs: num(process.env.REMINDER_AFTER_MIN, 1) * min,
    windowMs: num(process.env.WINDOW_MIN, 10) * min,
    hardMs: num(process.env.HARD_DEADLINE_MIN, 110) * min,
    negotiationMs: num(process.env.NEGOTIATION_MIN, 30) * min,
  }),
};

export const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
