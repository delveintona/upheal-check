import "server-only";
import { createClient } from "./supabase/server";
import { isUuid } from "./intakes";
import { REASONS, type Reason } from "./types";

// 공유 DB (ADR-041) — 다른 단체 실무자에게 보이는 표(shared_cases)에는 단체·국가·발생 연도·사유·등록 날짜만 있다.
// 어느 사건인지는 올린 단체만 보는 표(shared_case_sources)에 있다. 등록·내리기·요청·답은 모두 DB 함수로만 한다.
// 관계 이름(FK)에 기대지 않으려고 표를 따로 읽어 여기서 맞춘다.

export type SharedCase = {
  id: string;
  org_name: string;
  mine: boolean; // 우리 단체가 올린 건
  country: string;
  occurred_year: number | null;
  reason: Reason;
  registered_on: string; // YYYY-MM-DD
  case_no: string | null; // 우리 단체 건이고 사건과 묶여 있을 때만
  intake_id: string | null;
  requested: boolean; // 우리 단체가 요청해 답을 기다리는 중
};

export type ShareRequestStatus = "open" | "accepted" | "declined";

export type ShareRequestRow = {
  id: string;
  other_org: string; // 받은 요청이면 보낸 단체, 보낸 요청이면 받는 단체
  country: string | null;
  occurred_year: number | null;
  reason: Reason | null;
  case_no: string | null; // 받은 요청에서만 — 우리 어느 사건에 대한 요청인지
  intake_id: string | null;
  message: string;
  requested_on: string;
  status: ShareRequestStatus;
  reply: string | null;
  answered_on: string | null;
};

// "우리 사건에서 불러오기"에 쓰는 우리 단체 사건 (아직 공유 DB에 올리지 않은 것)
export type OwnCaseOption = {
  id: string;
  case_no: string;
  country: string | null;
  reason: Reason | null;
  occurred_year: number | null;
};

export type SharedBoardData = {
  cases: SharedCase[];
  received: ShareRequestRow[];
  sent: ShareRequestRow[];
  ownCases: OwnCaseOption[];
};

const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" });
const toDay = (iso: string | null) => (iso ? day.format(new Date(iso)) : null);

function firstOf(v: unknown): Record<string, unknown> | null {
  if (Array.isArray(v)) return (v[0] as Record<string, unknown> | undefined) ?? null;
  return (v as Record<string, unknown> | null) ?? null;
}

export async function loadSharedBoard(orgId: string | null): Promise<SharedBoardData> {
  const supabase = await createClient();
  const [orgs, cases, sources, requests, intakes] = await Promise.all([
    supabase.from("organizations").select("id, name"),
    supabase
      .from("shared_cases")
      .select("id, org_id, country, occurred_year, reason, registered_on")
      .order("registered_on", { ascending: false })
      .order("country", { ascending: true }),
    supabase.from("shared_case_sources").select("shared_case_id, intake_id"),
    supabase
      .from("share_requests")
      .select("id, shared_case_id, from_org, to_org, message, requested_at, status, reply, answered_at")
      .order("requested_at", { ascending: false }),
    supabase.from("intakes").select("id, case_no, intake_tags(country, reason, occurred_year)").order("case_no", { ascending: true }),
  ]);
  const failed = orgs.error ?? cases.error ?? sources.error ?? requests.error ?? intakes.error;
  if (failed) throw new Error(`공유 DB 조회 실패: ${failed.message}`);

  const orgName = new Map((orgs.data ?? []).map((o) => [o.id as string, o.name as string]));
  const caseNo = new Map((intakes.data ?? []).map((i) => [i.id as string, i.case_no as string]));
  const sourceOf = new Map((sources.data ?? []).map((s) => [s.shared_case_id as string, (s.intake_id as string | null) ?? null]));
  const sharedIntakes = new Set([...sourceOf.values()].filter((v): v is string => v !== null));
  const openFromUs = new Set(
    (requests.data ?? []).filter((r) => r.status === "open" && r.from_org === orgId).map((r) => r.shared_case_id as string),
  );

  const list: SharedCase[] = (cases.data ?? []).map((c) => {
    const mine = c.org_id === orgId;
    const intakeId = mine ? (sourceOf.get(c.id as string) ?? null) : null;
    return {
      id: c.id as string,
      org_name: orgName.get(c.org_id as string) ?? "알 수 없는 단체",
      mine,
      country: c.country as string,
      occurred_year: (c.occurred_year as number | null) ?? null,
      reason: c.reason as Reason,
      registered_on: c.registered_on as string,
      case_no: intakeId ? (caseNo.get(intakeId) ?? null) : null,
      intake_id: intakeId,
      requested: openFromUs.has(c.id as string),
    };
  });
  const byId = new Map((cases.data ?? []).map((c) => [c.id as string, c]));

  const toRow = (r: Record<string, unknown>, received: boolean): ShareRequestRow => {
    const c = byId.get(r.shared_case_id as string);
    const intakeId = received ? (sourceOf.get(r.shared_case_id as string) ?? null) : null;
    return {
      id: r.id as string,
      other_org: orgName.get((received ? r.from_org : r.to_org) as string) ?? "알 수 없는 단체",
      country: (c?.country as string | undefined) ?? null,
      occurred_year: (c?.occurred_year as number | null | undefined) ?? null,
      reason: (c?.reason as Reason | undefined) ?? null,
      case_no: intakeId ? (caseNo.get(intakeId) ?? null) : null,
      intake_id: intakeId,
      message: r.message as string,
      requested_on: toDay(r.requested_at as string) ?? "",
      status: r.status as ShareRequestStatus,
      reply: (r.reply as string | null) ?? null,
      answered_on: toDay((r.answered_at as string | null) ?? null),
    };
  };
  const all = (requests.data ?? []) as Record<string, unknown>[];

  const ownCases: OwnCaseOption[] = (intakes.data ?? [])
    .filter((i) => !sharedIntakes.has(i.id as string))
    .map((i) => {
      const tag = firstOf(i.intake_tags);
      const reason = tag?.reason as string | null | undefined;
      return {
        id: i.id as string,
        case_no: i.case_no as string,
        country: (tag?.country as string | null | undefined) ?? null,
        reason: reason && (REASONS as readonly string[]).includes(reason) ? (reason as Reason) : null,
        occurred_year: (tag?.occurred_year as number | null | undefined) ?? null,
      };
    });

  return {
    cases: list,
    received: all.filter((r) => r.to_org === orgId).map((r) => toRow(r, true)),
    sent: all.filter((r) => r.from_org === orgId).map((r) => toRow(r, false)),
    ownCases,
  };
}

export type SharedCaseInput = { country: string; reason: Reason; year: number | null; intakeId: string | null };

export async function registerSharedCase(input: SharedCaseInput) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("register_shared_case", {
    p_country: input.country,
    p_reason: input.reason,
    p_year: input.year,
    p_intake: input.intakeId,
  });
  if (error) throw new Error(`공유 DB 등록 실패: ${error.message}`);
}

export async function withdrawSharedCase(id: string) {
  if (!isUuid(id)) throw new Error("잘못된 ID입니다");
  const supabase = await createClient();
  const { error } = await supabase.rpc("withdraw_shared_case", { p_id: id });
  if (error) throw new Error(`공유 DB에서 내리기 실패: ${error.message}`);
}

export async function requestShare(sharedCaseId: string, message: string) {
  if (!isUuid(sharedCaseId)) throw new Error("잘못된 ID입니다");
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_share", { p_shared_case: sharedCaseId, p_message: message });
  if (error) throw new Error(`정보 공유 요청 실패: ${error.message}`);
}

export async function answerShareRequest(id: string, accept: boolean, reply: string | null) {
  if (!isUuid(id)) throw new Error("잘못된 ID입니다");
  const supabase = await createClient();
  const { error } = await supabase.rpc("answer_share_request", { p_id: id, p_accept: accept, p_reply: reply });
  if (error) throw new Error(`정보 공유 요청 답하기 실패: ${error.message}`);
}
