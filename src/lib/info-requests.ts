import "server-only";
import { cache } from "react";
import { createClient } from "./supabase/server";
import { INFO_ITEMS, type InfoItem, type InfoRequest, type OpenInfoRequestRow } from "./types";
import { isUuid } from "./intakes";

const COLUMNS =
  "id, intake_id, items, message, requested_at, response_text, responded_at, resolved_at, " +
  "requested_by:profiles!info_requests_requested_by_fkey(name), resolved_by:profiles!info_requests_resolved_by_fkey(name)";

type Raw = Record<string, unknown>;

function one(v: unknown) {
  return Array.isArray(v) ? (v[0] ?? null) : (v ?? null);
}

function toRequest({ requested_by, resolved_by, intake, ...rest }: Raw): unknown {
  return { ...rest, requested_by: one(requested_by), resolved_by: one(resolved_by), intake: one(intake) };
}

export async function listInfoRequests(intakeId: string): Promise<InfoRequest[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("info_requests")
    .select(COLUMNS)
    .eq("intake_id", intakeId)
    .order("requested_at", { ascending: false });
  if (error) throw new Error(`보완 요청 조회 실패: ${error.message}`);
  return ((data ?? []) as unknown as Raw[]).map((r) => toRequest(r) as InfoRequest);
}

export async function listOpenInfoRequests(): Promise<OpenInfoRequestRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("info_requests")
    .select(`${COLUMNS}, intake:intakes!info_requests_intake_id_fkey(id, case_no, is_detained)`)
    .is("resolved_at", null)
    // 신청자가 답변한 건(확인 필요)이 먼저, 그다음 오래 기다린 순
    .order("responded_at", { ascending: false, nullsFirst: false })
    .order("requested_at", { ascending: true });
  if (error) throw new Error(`보완 요청 목록 조회 실패: ${error.message}`);
  const now = Date.now();
  return ((data ?? []) as unknown as Raw[]).map((r) => {
    const row = toRequest(r) as Omit<OpenInfoRequestRow, "waiting_days">;
    return { ...row, waiting_days: Math.floor((now - new Date(row.requested_at).getTime()) / 86_400_000) };
  });
}

// 사건별 열린 보완 요청 수 — 목록·패널의 "보완 요청 중" 배지에 쓴다. 상태와 따로 본다 (ADR-051)
export async function openRequestCounts(): Promise<Map<string, number>> {
  const open = await listOpenInfoRequests();
  const m = new Map<string, number>();
  for (const r of open) m.set(r.intake_id, (m.get(r.intake_id) ?? 0) + 1);
  return m;
}

// 상태는 '보완 요청'인데 열린 요청 기록이 없는 사건 — 진행 상태 칸에서 상태만 바꾼 경우.
// 보완 요청 화면과 사이드바 숫자가 대시보드의 '보완 요청' 상태 수와 어긋나지 않게 함께 센다 (ADR-029)
export type StatusOnlyCase = { id: string; case_no: string; is_detained: boolean };

export async function listNeedsInfoWithoutRequest(open: OpenInfoRequestRow[]): Promise<StatusOnlyCase[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("intakes")
    .select("id, case_no, is_detained")
    .eq("status", "needs_info")
    .order("case_no", { ascending: true });
  if (error) throw new Error(`보완 요청 상태 사건 조회 실패: ${error.message}`);
  const withRequest = new Set(open.map((r) => r.intake?.id));
  return ((data ?? []) as StatusOnlyCase[]).filter((i) => !withRequest.has(i.id));
}

// 사이드바 "보완 요청" 숫자 = 보완 요청 화면에 나오는 줄 수
export const needsInfoCount = cache(async () => {
  const open = await listOpenInfoRequests();
  const statusOnly = await listNeedsInfoWithoutRequest(open);
  return open.length + statusOnly.length;
});

export function parseInfoRequestInput(items: unknown[], message: unknown): {
  value?: { items: InfoItem[]; message: string | null };
  error?: string;
} {
  const picked = [...new Set(items.filter((i): i is InfoItem => (INFO_ITEMS as readonly unknown[]).includes(i)))];
  const msg = typeof message === "string" && message.trim() ? message.trim() : null;
  if (picked.length === 0 && !msg) return { error: "부족한 항목을 고르거나 내용을 적어 주세요." };
  return { value: { items: picked, message: msg } };
}

export async function createInfoRequest(intakeId: string, input: { items: InfoItem[]; message: string | null }) {
  if (!isUuid(intakeId)) throw new Error("잘못된 인테이크 ID입니다");
  const supabase = await createClient();
  const { error } = await supabase.from("info_requests").insert({ intake_id: intakeId, ...input });
  if (error) throw new Error(`보완 요청 저장 실패: ${error.message}`);
}

export async function resolveInfoRequest(requestId: string, userId: string) {
  if (!isUuid(requestId)) throw new Error("잘못된 요청 ID입니다");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("info_requests")
    .update({ resolved_at: new Date().toISOString(), resolved_by: userId })
    .eq("id", requestId)
    .is("resolved_at", null)
    .select("id");
  if (error) throw new Error(`보완 요청 종료 실패: ${error.message}`);
  if (!data || data.length === 0) throw new Error("이미 종료되었거나 없는 요청입니다");
}
