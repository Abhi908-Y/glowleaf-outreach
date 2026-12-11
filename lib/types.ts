export type Status = "OFFERED" | "CONFIRMED" | "DECLINED" | "NO_RESPONSE" | "ESCALATED" | "MISSING_DATA";

export const isFinal = (s: Status) => s !== "OFFERED";

export interface Creator {
  id: string;
  name: string;
  email: string;
  niche: string;
  standardFee: number;
  maxFee: number;
}

export interface Invitation {
  inviteId: string;
  creatorId: string;
  campaign: string;
  deliverables: string;
  postDeadline: string;
  managerEmail: string;
  missing?: string[]; // what the sheet left out (campaign, deliverables, fees...): such an invitation is never emailed
}

export interface Issue {
  code: string;
  message: string;
  sheet?: string;
  row?: number;
}

export interface Timers {
  reminders: number; // follow-up emails to a silent creator before the window ends
  reminderGapMs: number; // least silence after our last email to a creator before a follow-up
  windowMs: number; // from upload until anyone still silent is marked NO_RESPONSE (the follow-up goes out halfway)
  hardMs: number; // from upload: nothing stays open past this, however often it is extended
  negotiationMs?: number; // a creator we countered or questioned gets this long after our last email before being closed (never past hardMs)
}

export interface Run {
  id: string;
  number: number; // campaign number: the first sheet ever run is campaign 1
  name: string;
  warnings?: { code: string; message: string; sheet?: string; row?: number }[];
  createdAt: number;
  mode: "live" | "simulate";
  fileName: string;
  total: number;
  managerEmails: string[];
  timers: Timers;
}

export interface InviteState {
  runId: string;
  order: number;
  inviteId: string;
  creator: Creator;
  campaign: string;
  deliverables: string;
  postDeadline: string;
  managerEmail: string;
  status: Status;
  agreedFee: number | null;
  counterSent: boolean;
  pendingFee?: number | null; // a fee within the maximum that the creator asked for and we agreed to; a deal only once they say yes to it
  clarifySent: boolean;
  reminders: number; // follow-ups sent so far
  doNotContact: boolean;
  escalationReason: string | null;
  missing?: string[];
  lastEvent: string;
  lastOutboundAt: number;
  updatedAt: number;
}

export type MailKind =
  | "offer"
  | "confirm"
  | "counter"
  | "agree"
  | "polite_no"
  | "decline_ack"
  | "clarify"
  | "reminder"
  | "holding"
  | "escalation"
  | "summary"
  | "validation"
  | "reply";

export interface MailRecord {
  runId: string;
  at: number;
  direction: "out" | "in";
  inviteId: string | null;
  to: string;
  from: string;
  subject: string;
  body: string;
  kind: MailKind;
  status: "sent" | "simulated" | "failed" | "received";
  error?: string;
}

// What one manager is emailed: only the invitations that manager is responsible for.
export interface ManagerSummary {
  manager: string;
  lines: string[];
  sentAt: number;
  mailStatus?: MailRecord["status"];
}

export interface Summary {
  claimedAt: number;
  sentAt?: number;
  lines?: string[];
  to?: string[];
  mailStatus?: MailRecord["status"];
}
