export type Status = "OFFERED" | "CONFIRMED" | "DECLINED" | "NO_RESPONSE" | "ESCALATED";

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
}

export interface Issue {
  code: string;
  message: string;
  sheet?: string;
  row?: number;
}

export interface Timers {
  reminders: number; // follow-up emails to a silent creator before giving up
  reminderGapMs: number; // silence before each follow-up
  cutoffGapMs: number; // silence after the last follow-up before NO_RESPONSE
  hardMs: number; // from upload: anything still open is closed as NO_RESPONSE
  noReplyGraceMs: number; // if nobody has replied at all, how long after upload before the follow-up goes out
}

export interface Run {
  id: string;
  number: number; // campaign number: the first sheet ever run is campaign 1
  name: string;
  warnings?: { code: string; message: string; sheet?: string; row?: number }[];
  createdAt: number;
  firstReplyAt?: number; // when the first reply arrived: silence is counted from here, not from the upload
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
  clarifySent: boolean;
  reminders: number; // follow-ups sent so far
  doNotContact: boolean;
  escalationReason: string | null;
  lastEvent: string;
  lastOutboundAt: number;
  updatedAt: number;
}

export type MailKind =
  | "offer"
  | "confirm"
  | "counter"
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
