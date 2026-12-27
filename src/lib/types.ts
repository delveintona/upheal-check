import type { Stage } from "./procedure";

export const STATUSES = ["new", "reviewing", "needs_info", "in_progress", "closed"] as const;
export type Status = (typeof STATUSES)[number];

export const REASONS = ["war", "disaster", "political", "religion", "other"] as const;
export type Reason = (typeof REASONS)[number];

export const SOURCES = ["mail", "form", "other"] as const;
export type Source = (typeof SOURCES)[number];

export type IntakeTag = {
  country: string | null;
  reason: Reason | null;
  occurred_year: number | null; // 발생 연도 (ADR-041)
  // 어필 설문 반영 (ADR-051) — 마이그레이션 전에는 없다
  procedure_stage?: Stage | null;
  decision_notified_on?: string | null;
  residence_status?: string | null;
  residence_expires_on?: string | null;
  extra: Record<string, unknown>;
  tagged_at: string;
};

export type IntakeListItem = {
  id: string;
  raw_text?: string;
  case_no: string;
  received_at: string | null;
  source: Source;
  language: string | null;
  status: Status;
  is_detained: boolean;
  assignee_id?: string | null;
  assignee: { name: string } | null;
  tag:
    | (Pick<IntakeTag, "country" | "reason" | "procedure_stage" | "decision_notified_on" | "residence_status" | "residence_expires_on"> & {
        extra?: Record<string, unknown>;
      })
    | null;
};

export type IntakeDetail = IntakeListItem & {
  raw_text: string;
  assignee_id: string | null;
  applicant_id: string | null;
  raw_attachments: unknown[];
  created_at: string;
  tag: IntakeTag | null;
};

export type StatusHistoryEntry = {
  id: string;
  from_status: Status | null;
  to_status: Status;
  changed_at: string;
  changed_by: { name: string } | null;
};

export type StaffOption = { id: string; name: string };

export type StaffUser = {
  id: string;
  name: string;
  email: string | null;
  // 소속 단체와 관리자 표시 (ADR-041). 신청자는 단체가 없다.
  orgId: string | null;
  orgName: string | null;
  isAdmin: boolean;
};

export const INFO_ITEMS = ["when", "where", "who", "what", "why", "documents", "other"] as const;
export type InfoItem = (typeof INFO_ITEMS)[number];

export type InfoRequest = {
  id: string;
  intake_id: string;
  items: InfoItem[];
  message: string | null;
  requested_at: string;
  requested_by: { name: string } | null;
  response_text: string | null;
  responded_at: string | null;
  resolved_at: string | null;
  resolved_by: { name: string } | null;
};

export type OpenInfoRequestRow = InfoRequest & {
  intake: { id: string; case_no: string; is_detained: boolean } | null;
  waiting_days: number;
};

export type MySubmission = {
  case_no: string;
  received_at: string | null;
  status: Status;
  open_requests: { id: string; items: InfoItem[]; message: string | null; requested_at: string; responded: boolean }[];
};

// pending: 실무자 가입 신청 후 승인 대기, rejected: 거절됨 — 둘 다 아무 자료도 볼 수 없다 (ADR-041)
export type Role = "staff" | "applicant" | "pending" | "rejected";
