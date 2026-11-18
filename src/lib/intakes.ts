import "server-only";
import { cache } from "react";
import { createClient } from "./supabase/server";
import { DOCUMENT_KEYS, isDocumentKey, type DocumentKey } from "./documents";
import { OCCURRED_YEAR_MIN, occurredYearMax, parseOccurredYear } from "./occurred-year";
import {
  REASONS,
  SOURCES,
  STATUSES,
  type IntakeDetail,
  type IntakeListItem,
  type Reason,
  type Source,
  type StaffOption,
  type Status,
  type StatusHistoryEntry,
} from "./types";

// 모든 함수는 호출 전에 requireStaff()/checkStaff()로 권한을 확인했다고 가정한다.
// 그래도 실제 접근 통제는 RLS가 한다 — 여기서 빠뜨려도 staff가 아니면 빈 결과가 나온다.

export type IntakeFilters = {
  country?: string[];
  reason?: Reason[];
  status?: Status[];
  from?: string; // YYYY-MM-DD
  to?: string;
  detained?: boolean;
  unassigned?: boolean; // 담당자 없는 건만
  doc?: DocumentKey[]; // 고른 서류를 모두 낸 건 (AND)
  q?: string; // 접수번호·언어·원문 글자 그대로 검색
  sort?: CaseSort; // 목록 정렬 — 필터가 아니다 (hasFilters에서 빼고 셈)
};

// 사건 탭 정렬 기준. 없으면 기본(묶음 건수 많은 순).
export const CASE_SORTS = ["oldest", "recent", "viewed"] as const;
export type CaseSort = (typeof CASE_SORTS)[number];

const LIST_COLUMNS =
  "id, case_no, received_at, source, language, status, is_detained, raw_text, assignee_id, assignee:profiles!intakes_assignee_id_fkey(name)";

type RawRow = Record<string, unknown> & { intake_tags?: unknown; assignee?: unknown };

// PostgREST는 1:1 관계를 객체로, 그 외는 배열로 돌려준다. 어느 쪽이든 단일 값으로 맞춘다.
function one(value: unknown) {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function flatten<T>({ intake_tags, assignee, ...rest }: RawRow): T {
  return { ...rest, assignee: one(assignee), tag: one(intake_tags) } as T;
}

const MISSING_COUNTRY = "__missing__";

export async function listIntakes(filters: IntakeFilters = {}): Promise<IntakeListItem[]> {
  const supabase = await createClient();
  const countries = filters.country ?? [];
  const wantsMissingCountry = countries.includes(MISSING_COUNTRY);
  const namedCountries = countries.filter((c) => c !== MISSING_COUNTRY);
  const filtersOnTag = countries.length > 0 || (filters.reason?.length ?? 0) > 0 || (filters.doc?.length ?? 0) > 0;
  const tagJoin = filtersOnTag ? "intake_tags!inner(country, reason, extra)" : "intake_tags(country, reason, extra)";

  let query = supabase
    .from("intakes")
    .select(`${LIST_COLUMNS}, ${tagJoin}`)
    // 구금 확정 건이 대기열 맨 위 (워크시트 2 "긴급 건 표시")
    .order("is_detained", { ascending: false })
    .order("received_at", { ascending: false, nullsFirst: false })
    .order("case_no", { ascending: true });

  if (namedCountries.length && wantsMissingCountry) {
    query = query.or(
      `country.in.(${namedCountries.map(quote).join(",")}),country.is.null`,
      { referencedTable: "intake_tags" },
    );
  } else if (namedCountries.length) {
    query = query.in("intake_tags.country", namedCountries);
  } else if (wantsMissingCountry) {
    query = query.is("intake_tags.country", null);
  }
  if (filters.reason?.length) query = query.in("intake_tags.reason", filters.reason);
  if (filters.status?.length) query = query.in("status", filters.status);
  if (filters.from) query = query.gte("received_at", filters.from);
  if (filters.to) query = query.lte("received_at", filters.to);
  if (filters.detained) query = query.eq("is_detained", true);
  if (filters.unassigned) query = query.is("assignee_id", null);
  if (filters.doc?.length) query = query.contains("intake_tags.extra", { documents: filters.doc });
  if (filters.q) {
    // LIKE 와일드카드(%, _)와 역슬래시는 글자 그대로 찾도록 이스케이프
    const pattern = quote(`*${filters.q.replace(/[%_\\]/g, (c) => `\\${c}`)}*`);
    query = query.or(`case_no.ilike.${pattern},language.ilike.${pattern},raw_text.ilike.${pattern}`);
  }

  const { data, error } = await query;
  if (error) throw new Error(`인테이크 목록 조회 실패: ${error.message}`);

  return ((data ?? []) as unknown as RawRow[]).map((row) => flatten<IntakeListItem>(row));
}

// PostgREST or() 필터 안의 값은 따옴표로 감싸야 쉼표·괄호가 깨지지 않는다.
function quote(v: string) {
  return `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export async function getIntake(id: string): Promise<IntakeDetail | null> {
  if (!isUuid(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("intakes")
    .select(`${LIST_COLUMNS}, assignee_id, applicant_id, raw_attachments, created_at, intake_tags(country, reason, occurred_year, extra, tagged_at)`)
    .eq("id", id)
    .maybeSingle();

  if (error) throw new Error(`인테이크 조회 실패: ${error.message}`);
  if (!data) return null;
  return flatten<IntakeDetail>(data as unknown as RawRow);
}

export async function getStatusHistory(id: string): Promise<StatusHistoryEntry[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("status_history")
    .select("id, from_status, to_status, changed_at, changed_by:profiles!status_history_changed_by_fkey(name)")
    .eq("intake_id", id)
    .order("changed_at", { ascending: false });

  if (error) throw new Error(`상태 이력 조회 실패: ${error.message}`);
  return ((data ?? []) as unknown as RawRow[]).map(
    ({ changed_by, ...rest }) => ({ ...rest, changed_by: one(changed_by) }) as StatusHistoryEntry,
  );
}

export async function listCountries(): Promise<string[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("intake_tags").select("country").not("country", "is", null);
  if (error) throw new Error(`국가 목록 조회 실패: ${error.message}`);
  return [...new Set((data ?? []).map((r) => r.country as string))].sort((a, b) => a.localeCompare(b, "ko"));
}

export async function listStaff(): Promise<StaffOption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").select("id, name").eq("role", "staff").order("name");
  if (error) throw new Error(`담당자 목록 조회 실패: ${error.message}`);
  return (data ?? []).map((r) => ({ id: r.id as string, name: (r.name as string) || "이름 없음" }));
}

// 사이드바(메뉴 숫자·접수 현황 카드)용 가벼운 집계 — 상태·담당자만 읽는다.
export const shellCounts = cache(async (userId: string) => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("intakes").select("status, assignee_id");
  if (error) throw new Error(`접수 현황 조회 실패: ${error.message}`);
  const rows = (data ?? []) as { status: Status; assignee_id: string | null }[];
  const open = rows.filter((r) => r.status !== "closed");
  return {
    mine: open.filter((r) => r.assignee_id === userId).length,
    openTotal: open.length,
    byStatus: countByStatus(rows),
  };
});

// 종결일 = 상태 이력에서 마지막으로 "종결"이 된 때 (과거 사건 화면의 종결일·걸린 기간)
export async function closedDates(): Promise<Map<string, string>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("status_history")
    .select("intake_id, changed_at")
    .eq("to_status", "closed")
    .order("changed_at", { ascending: true });
  if (error) throw new Error(`종결일 조회 실패: ${error.message}`);
  return new Map((data ?? []).map((r) => [r.intake_id as string, (r.changed_at as string).slice(0, 10)]));
}

export function countByStatus(items: Pick<IntakeListItem, "status">[]) {
  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<Status, number>;
  for (const item of items) counts[item.status] += 1;
  return counts;
}

// ------------------------------------------------------------
// 정리 항목·진행 상태 수정 (원문은 건드리지 않는다)
// ------------------------------------------------------------

// documents·occurred_year가 undefined면 그 값은 건드리지 않는다 (API에서 국가·사유만 보낼 때).
// occurred_year: 발생 연도, null이면 비움 (ADR-041)
export type TagInput = {
  country: string | null;
  reason: Reason | null;
  occurred_year?: number | null;
  documents?: DocumentKey[];
};
export type WorkflowInput = { status?: Status; assignee_id?: string | null; is_detained?: boolean };

export async function updateTags(intakeId: string, input: TagInput, userId: string) {
  if (!isUuid(intakeId)) throw new Error("잘못된 인테이크 ID입니다");
  const supabase = await createClient();
  const { documents, occurred_year, ...rest } = input;
  const values: Record<string, unknown> = { ...rest, tagged_by: userId, tagged_at: new Date().toISOString() };
  if (occurred_year !== undefined) values.occurred_year = occurred_year;
  if (documents !== undefined) {
    // extra의 다른 값은 보존하고 documents만 바꾼다
    const { data: current } = await supabase.from("intake_tags").select("extra").eq("intake_id", intakeId).maybeSingle();
    values.extra = { ...((current?.extra as Record<string, unknown>) ?? {}), documents };
  }

  // upsert는 intake_id까지 UPDATE하려 해 컬럼 권한에 걸리므로, 있으면 UPDATE·없으면 INSERT.
  const { data: updated, error } = await supabase
    .from("intake_tags")
    .update(values)
    .eq("intake_id", intakeId)
    .select("id");
  if (error) throw new Error(`정리 항목 저장 실패: ${error.message}`);
  if (updated && updated.length > 0) return;

  const { error: insertError } = await supabase.from("intake_tags").insert({ intake_id: intakeId, ...values });
  if (insertError) throw new Error(`정리 항목 저장 실패: ${insertError.message}`);
}

export async function updateWorkflow(intakeId: string, input: WorkflowInput) {
  if (!isUuid(intakeId)) throw new Error("잘못된 인테이크 ID입니다");
  const patch: WorkflowInput = {};
  if (input.status !== undefined) patch.status = input.status;
  if (input.assignee_id !== undefined) patch.assignee_id = input.assignee_id;
  if (input.is_detained !== undefined) patch.is_detained = input.is_detained;
  if (Object.keys(patch).length === 0) return;

  const supabase = await createClient();
  const { data, error } = await supabase.from("intakes").update(patch).eq("id", intakeId).select("id");
  if (error) throw new Error(`진행 상태 저장 실패: ${error.message}`);
  if (!data || data.length === 0) throw new Error("인테이크를 찾을 수 없습니다");
}

export function parseTagInput(body: Record<string, unknown>): { value?: TagInput; error?: string } {
  const country = optionalText(body.country);
  const reason = optionalText(body.reason);
  if (reason && !(REASONS as readonly string[]).includes(reason)) {
    return { error: `reason은 ${REASONS.join("|")} 중 하나여야 합니다` };
  }
  const value: TagInput = { country, reason: reason as Reason | null };
  if (body.occurred_year !== undefined) {
    const year = parseOccurredYear(body.occurred_year);
    if (year === undefined) {
      return { error: `occurred_year는 비우거나 ${OCCURRED_YEAR_MIN}~${occurredYearMax()} 사이의 연도여야 합니다` };
    }
    value.occurred_year = year;
  }
  if (body.documents !== undefined) {
    if (!Array.isArray(body.documents) || !body.documents.every(isDocumentKey)) {
      return { error: `documents는 [${DOCUMENT_KEYS.join("|")}] 배열이어야 합니다` };
    }
    value.documents = [...new Set(body.documents as DocumentKey[])];
  }
  return { value };
}

export function parseWorkflowInput(body: Record<string, unknown>): { value?: WorkflowInput; error?: string } {
  const value: WorkflowInput = {};
  if (body.status !== undefined) {
    if (!(STATUSES as readonly unknown[]).includes(body.status)) {
      return { error: `status는 ${STATUSES.join("|")} 중 하나여야 합니다` };
    }
    value.status = body.status as Status;
  }
  if (body.assignee_id !== undefined) {
    const a = optionalText(body.assignee_id);
    if (a && !isUuid(a)) return { error: "assignee_id 형식이 잘못되었습니다" };
    value.assignee_id = a;
  }
  if (body.is_detained !== undefined) {
    if (typeof body.is_detained !== "boolean") return { error: "is_detained는 true/false여야 합니다" };
    value.is_detained = body.is_detained;
  }
  return { value };
}

// ------------------------------------------------------------
// 인테이크 통합 (POST /api/intakes)
// 여러 형식의 입력을 공통 항목으로 매핑한다. 원문은 받은 그대로 저장한다 — trim조차 하지 않는다.
// ------------------------------------------------------------

export type IntakeInput = {
  case_no: string;
  received_at: string | null;
  source: Source;
  language: string | null;
  raw_text: string;
  is_detained: boolean;
  country: string | null;
  reason: Reason | null;
  raw_attachments: Attachment[];
};

// 어디서 가져온 파일인지 — 파일 내용은 담지 않는다. drive_id로 "이미 가져온 드라이브 파일"을 가린다 (ADR-021).
export type Attachment = { source: "drive" | "upload"; name: string; drive_id?: string };

function parseAttachments(v: unknown): Attachment[] | null {
  if (v === undefined) return [];
  if (!Array.isArray(v)) return null;
  const out: Attachment[] = [];
  for (const a of v) {
    if (!a || typeof a !== "object") return null;
    const { source, name, drive_id } = a as Record<string, unknown>;
    if ((source !== "drive" && source !== "upload") || typeof name !== "string") return null;
    if (drive_id !== undefined && (typeof drive_id !== "string" || !/^[\w-]+$/.test(drive_id))) return null;
    out.push({ source, name: name.slice(0, 200), ...(drive_id ? { drive_id } : {}) });
  }
  return out;
}

export type ValidationError = { index: number; field: string; message: string };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function optionalText(v: unknown): string | null {
  return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
}

export function normalizeIntakes(body: unknown): {
  items: IntakeInput[];
  errors: ValidationError[];
} {
  const list = Array.isArray(body)
    ? body
    : body && typeof body === "object" && Array.isArray((body as { intakes?: unknown }).intakes)
      ? (body as { intakes: unknown[] }).intakes
      : [body];

  const items: IntakeInput[] = [];
  const errors: ValidationError[] = [];

  list.forEach((raw, index) => {
    if (!raw || typeof raw !== "object") {
      errors.push({ index, field: "*", message: "객체가 아닙니다" });
      return;
    }
    const r = raw as Record<string, unknown>;

    const case_no = optionalText(r.case_no);
    if (!case_no) errors.push({ index, field: "case_no", message: "필수 항목입니다" });

    if (typeof r.raw_text !== "string" || r.raw_text.length === 0) {
      errors.push({ index, field: "raw_text", message: "원문이 비어 있습니다" });
    }

    const received_at = optionalText(r.received_at);
    if (received_at && !DATE_RE.test(received_at)) {
      errors.push({ index, field: "received_at", message: "YYYY-MM-DD 형식이어야 합니다" });
    }

    const source = optionalText(r.source) ?? "other";
    if (!(SOURCES as readonly string[]).includes(source)) {
      errors.push({ index, field: "source", message: `${SOURCES.join("|")} 중 하나여야 합니다` });
    }

    const reason = optionalText(r.reason);
    if (reason && !(REASONS as readonly string[]).includes(reason)) {
      errors.push({ index, field: "reason", message: `${REASONS.join("|")} 중 하나여야 합니다` });
    }

    const raw_attachments = parseAttachments(r.raw_attachments);
    if (!raw_attachments) {
      errors.push({ index, field: "raw_attachments", message: "[{source, name, drive_id?}] 배열이어야 합니다" });
    }

    if (errors.some((e) => e.index === index)) return;

    items.push({
      case_no: case_no!,
      received_at,
      source: source as Source,
      language: optionalText(r.language),
      raw_text: r.raw_text as string,
      is_detained: r.is_detained === true,
      country: optionalText(r.country),
      reason: reason as Reason | null,
      raw_attachments: raw_attachments!,
    });
  });

  return { items, errors };
}

export async function createIntakes(items: IntakeInput[]) {
  const supabase = await createClient();

  const { data: inserted, error } = await supabase
    .from("intakes")
    .insert(
      items.map(({ case_no, received_at, source, language, raw_text, is_detained, raw_attachments }) => ({
        case_no,
        received_at,
        source,
        language,
        raw_text,
        is_detained,
        raw_attachments,
      })),
    )
    .select("id, case_no");

  if (error) throw new Error(`인테이크 저장 실패: ${error.message}`);

  const idByCase = new Map((inserted ?? []).map((r) => [r.case_no as string, r.id as string]));
  const tags = items
    .filter((i) => i.country || i.reason)
    .map((i) => ({ intake_id: idByCase.get(i.case_no)!, country: i.country, reason: i.reason }));

  if (tags.length > 0) {
    const { error: tagError } = await supabase.from("intake_tags").insert(tags);
    if (tagError) throw new Error(`정리 항목 저장 실패: ${tagError.message}`);
  }

  return inserted ?? [];
}

// 이미 인테이크로 가져온 드라이브 파일 ID들
export async function importedDriveIds(): Promise<Set<string>> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("intakes").select("raw_attachments");
  if (error) throw new Error(`가져온 파일 조회 실패: ${error.message}`);
  const ids = new Set<string>();
  for (const r of data ?? []) {
    for (const a of (r.raw_attachments as Attachment[] | null) ?? []) if (a?.drive_id) ids.add(a.drive_id);
  }
  return ids;
}

export function isUuid(v: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

// ------------------------------------------------------------
// 필터 파싱 — ?country=A국&country=B국&reason=war,political 둘 다 허용
// ------------------------------------------------------------

type ParamSource = URLSearchParams | Record<string, string | string[] | undefined>;

function getAll(params: ParamSource, key: string): string[] {
  const raw = params instanceof URLSearchParams ? params.getAll(key) : [params[key] ?? []].flat();
  return raw
    .flatMap((v) => v.split(","))
    .map((v) => v.trim())
    .filter(Boolean);
}

function pick<T extends string>(values: string[], allowed: readonly T[]): T[] | undefined {
  const picked = values.filter((v): v is T => (allowed as readonly string[]).includes(v));
  return picked.length ? [...new Set(picked)] : undefined;
}

export function parseFilters(params: ParamSource): IntakeFilters {
  const country = [...new Set(getAll(params, "country"))];
  const from = getAll(params, "from")[0];
  const to = getAll(params, "to")[0];
  return {
    country: country.length ? country : undefined,
    reason: pick(getAll(params, "reason"), REASONS),
    status: pick(getAll(params, "status"), STATUSES),
    from: from && DATE_RE.test(from) ? from : undefined,
    to: to && DATE_RE.test(to) ? to : undefined,
    detained: getAll(params, "detained")[0] === "1" || undefined,
    unassigned: getAll(params, "unassigned")[0] === "1" || undefined,
    doc: pick(getAll(params, "doc"), DOCUMENT_KEYS),
    sort: pick(getAll(params, "sort"), CASE_SORTS)?.[0],
    // 검색어는 쉼표로 나누지 않는다 — 입력한 글자 그대로
    q: (params instanceof URLSearchParams ? params.get("q") : [params.q].flat()[0])?.trim() || undefined,
  };
}

export function hasFilters(f: IntakeFilters) {
  return Boolean(
    f.country?.length ||
      f.reason?.length ||
      f.status?.length ||
      f.from ||
      f.to ||
      f.detained ||
      f.unassigned ||
      f.doc?.length ||
      f.q,
  );
}

export { MISSING_COUNTRY };
