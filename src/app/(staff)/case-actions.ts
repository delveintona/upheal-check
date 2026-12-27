"use server";

import { refresh } from "next/cache";
import { requireStaff } from "@/lib/dal";
import { classify } from "@/lib/classify";
import type { FormRow } from "@/lib/form-response";
import { getFormRow } from "@/lib/intakes";
import { savedSummary, summarizeRaw, summaryEnabled, type SummaryResult } from "@/lib/ai-summary";
import { documentsOf } from "@/lib/documents";
import { closedDates, getIntake, getStatusHistory, isUuid, listCountries, listIntakes, listStaff, setTagDate, updateWorkflow } from "@/lib/intakes";
import { toCaseRows, type CaseRow } from "@/lib/case-rows";
import { assignmentDenied, failMessage } from "@/lib/errors";
import { listInfoRequests, openRequestCounts } from "@/lib/info-requests";
import { occurredYearMax } from "@/lib/occurred-year";
import { listDriveAll } from "@/lib/intake-import";
import { detentionHint } from "@/lib/rules";
import { attachmentsOf } from "./intakes/[id]/attachments";

// "나에게 배정" — 담당자만 바꾼다. 상태·원문은 건드리지 않는다. (ADR-021)
export async function assignToMe(intakeId: string): Promise<{ ok: boolean; message?: string }> {
  const user = await requireStaff();
  if (!isUuid(intakeId)) return { ok: false, message: "잘못된 요청입니다." };
  try {
    await updateWorkflow(intakeId, { assignee_id: user.id });
  } catch (e) {
    // 그 사이 다른 사람이 맡았으면 DB가 거절한다 — 그 뜻을 그대로 알린다 (ADR-041)
    return { ok: false, message: assignmentDenied(e) ?? failMessage("배정", e) };
  }
  refresh();
  return { ok: true };
}

// 목록에서 바로 기한 날짜 넣기 (ADR-060) — kind: notice = 최초 결과 통지일(이의신청 기한 = 통지일 + 30일), residence = 체류 만료일. 비우려면 day를 ""로.
export async function saveDueDate(intakeId: string, kind: "notice" | "residence", day: string): Promise<{ ok: boolean; message?: string }> {
  const user = await requireStaff();
  if (!isUuid(intakeId) || (kind !== "notice" && kind !== "residence")) return { ok: false, message: "잘못된 요청입니다." };
  if (day !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false, message: "날짜를 확인하세요." };
  try {
    const r = await setTagDate(intakeId, kind, day === "" ? null : day, user.id);
    if (r.missingColumn) return { ok: false, message: "DB에 기한 칸이 아직 없습니다 — 관리자가 마이그레이션(20261124000000)을 실행해야 합니다." };
  } catch (e) {
    return { ok: false, message: failMessage("기한을 저장", e) };
  }
  refresh();
  return { ok: true };
}

// 새로고침 뒤 가운데 패널이 열어 두었던 사건을 다시 그릴 때 — 목록이 없는 화면(대시보드 등)에서도 탭이 비지 않게 (ADR-030)
export async function loadCaseRows(ids: string[]): Promise<CaseRow[]> {
  await requireStaff();
  const want = new Set(ids.filter(isUuid));
  if (want.size === 0) return [];
  const [intakes, closed, openCounts] = await Promise.all([listIntakes(), closedDates(), openRequestCounts()]);
  return toCaseRows(
    intakes.filter((i) => want.has(i.id)),
    closed,
    openCounts,
    intakes,
  );
}

// 가운데 패널의 "상세정보" — 사건 상세 화면과 같은 정보를 한 번에 불러온다 (ADR-023). 읽기만 한다.
// 사건 조회와 나머지 조회를 한꺼번에 보낸다 — 사건을 먼저 기다리던 한 차례를 줄였다 (ADR-037).
export async function loadCaseDetail(intakeId: string) {
  const user = await requireStaff();
  if (!isUuid(intakeId)) return null;
  const [intake, history, staff, countries, infoRequests] = await Promise.all([
    getIntake(intakeId),
    getStatusHistory(intakeId),
    listStaff(),
    listCountries(),
    listInfoRequests(intakeId),
  ]);
  if (!intake) return null;
  return {
    id: intake.id,
    case_no: intake.case_no,
    received_at: intake.received_at,
    source: intake.source,
    language: intake.language,
    status: intake.status,
    assignee_id: intake.assignee_id,
    is_detained: intake.is_detained,
    applicant_id: intake.applicant_id,
    country: intake.tag?.country ?? null,
    reason: intake.tag?.reason ?? null,
    occurred_year: intake.tag?.occurred_year ?? null,
    occurred_year_max: occurredYearMax(),
    // 어필 설문 반영 칸 (ADR-051) — 마이그레이션 전에는 비어 있다
    procedure_stage: intake.tag?.procedure_stage ?? null,
    decision_notified_on: intake.tag?.decision_notified_on ?? null,
    residence_status: intake.tag?.residence_status ?? null,
    residence_expires_on: intake.tag?.residence_expires_on ?? null,
    documents: documentsOf(intake.tag?.extra),
    detentionHint: detentionHint(intake.raw_text),
    suggestion: classify(intake.raw_text, countries),
    history,
    staff,
    // 담당자 칸에 무엇을 고를 수 있는지 정할 때 쓴다 — 관리자만 남에게 배정 (ADR-041)
    me: { id: user.id, isAdmin: user.isAdmin },
    countries,
    infoRequests,
    // 함께 받은 파일 — 이름·출처만. 드라이브 파일은 상세정보에서 다시 받아 열 수 있다 (ADR-037)
    raw_attachments: attachmentsOf(intake.raw_attachments),
  };
}

// 사건 상세 "함께 낸 서류" 옆에 보일 드라이브 파일 이름 — 사건 폴더의 모든 파일(한글 서식만이 아니라 스캔본·사진도). 읽기만 하고 이름만 돌려준다.
// 드라이브가 연결되지 않았거나 실패하면 빈 목록 — 서류 체크는 그대로 된다.
export async function loadDriveFileNames(): Promise<{ id: string; name: string; caseNo: string | null }[]> {
  await requireStaff();
  try {
    const list = await listDriveAll();
    return list.configured ? list.files.map((f) => ({ id: f.id, name: f.name, caseNo: f.caseNo })) : [];
  } catch {
    return [];
  }
}

export type CaseDetail =NonNullable<Awaited<ReturnType<typeof loadCaseDetail>>>;

// 원문 요약 (ADR-061) — 저장된 요약이 있으면 돌려주고, API는 부르지 않는다. 화면이 열릴 때 쓴다.
export async function loadSummary(intakeId: string): Promise<{ enabled: boolean; saved: { text: string; at: string } | null }> {
  await requireStaff();
  if (!isUuid(intakeId)) return { enabled: false, saved: null };
  const enabled = summaryEnabled();
  const intake = await getIntake(intakeId); // 권한(RLS)이 있는 사건만 읽힌다
  return { enabled, saved: intake ? await savedSummary(intakeId, intake.raw_text) : null };
}

// 버튼을 눌렀을 때만 그 사건의 원문을 외부 AI(Google Gemini)로 보낸다. 결과는 화면에 보이고 이 컴퓨터에만 저장된다. 원문은 고치지 않는다.
export async function summarizeCase(intakeId: string, force = false): Promise<SummaryResult> {
  await requireStaff();
  if (!isUuid(intakeId)) return { ok: false, message: "잘못된 요청입니다." };
  try {
    const intake = await getIntake(intakeId);
    if (!intake) return { ok: false, message: "사건을 찾을 수 없습니다." };
    return await summarizeRaw(intakeId, intake.raw_text, force);
  } catch (e) {
    return { ok: false, message: failMessage("원문을 요약", e) };
  }
}

// 응답 시트 한 줄(열 순서 그대로) — 저장해 둔 사건만 있다. DB에 칸이 아직 없거나 없는 사건이면 null (그때는 원문 줄로 읽는다). 읽기만 한다 (ADR-063)
export async function loadFormRow(intakeId: string): Promise<FormRow | null> {
  await requireStaff();
  if (!isUuid(intakeId)) return null;
  try {
    return await getFormRow(intakeId);
  } catch {
    return null;
  }
}
