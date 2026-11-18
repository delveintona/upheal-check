"use server";

import { refresh } from "next/cache";
import { requireStaff } from "@/lib/dal";
import { classify } from "@/lib/classify";
import { documentsOf } from "@/lib/documents";
import { closedDates, getIntake, getStatusHistory, isUuid, listCountries, listIntakes, listStaff, updateWorkflow } from "@/lib/intakes";
import { toCaseRows, type CaseRow } from "@/lib/case-rows";
import { assignmentDenied, failMessage } from "@/lib/errors";
import { listInfoRequests } from "@/lib/info-requests";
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

// 새로고침 뒤 가운데 패널이 열어 두었던 사건을 다시 그릴 때 — 목록이 없는 화면(대시보드 등)에서도 탭이 비지 않게 (ADR-030)
export async function loadCaseRows(ids: string[]): Promise<CaseRow[]> {
  await requireStaff();
  const want = new Set(ids.filter(isUuid));
  if (want.size === 0) return [];
  const [intakes, closed] = await Promise.all([listIntakes(), closedDates()]);
  return toCaseRows(
    intakes.filter((i) => want.has(i.id)),
    closed,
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
