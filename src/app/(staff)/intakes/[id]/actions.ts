"use server";

import { refresh } from "next/cache";
import { requireStaff } from "@/lib/dal";
import { isUuid, parseTagInput, parseWorkflowInput, updateTags, updateWorkflow } from "@/lib/intakes";
import { createInfoRequest, parseInfoRequestInput, resolveInfoRequest } from "@/lib/info-requests";
import { assignmentDenied, failMessage } from "@/lib/errors";
import { occurredYearRule, parseOccurredYear } from "@/lib/occurred-year";

export type FormState = { ok: boolean; message: string | null; warn?: boolean }; // warn: 저장은 됐지만 알릴 것이 있다(절차 정보 칸이 DB에 없음 등)

// Server Action은 공개 엔드포인트다 — 매번 staff를 다시 확인한다.

export async function saveTags(intakeId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireStaff();
  if (!isUuid(intakeId)) return { ok: false, message: "잘못된 요청입니다." };

  // 발생 연도는 화면 말로 먼저 본다 (parseTagInput의 오류 글은 API용)
  const year = parseOccurredYear(formData.get("occurred_year"));
  if (year === undefined) return { ok: false, message: occurredYearRule() };

  const { value, error } = parseTagInput({
    country: formData.get("country"),
    reason: formData.get("reason"),
    occurred_year: year,
    documents: formData.getAll("documents"),
    // 어필 설문 반영 칸 (ADR-051) — 폼에 칸이 있을 때만 보낸다
    ...(formData.has("procedure_stage")
      ? {
          procedure_stage: formData.get("procedure_stage"),
          decision_notified_on: formData.get("decision_notified_on"),
          residence_status: formData.get("residence_status"),
          residence_expires_on: formData.get("residence_expires_on"),
        }
      : {}),
  });
  if (error || !value) return { ok: false, message: error ?? "입력값을 확인하세요." };

  let skippedNew = false;
  try {
    ({ skippedNew } = await updateTags(intakeId, value, user.id));
  } catch (e) {
    return { ok: false, message: failMessage("정리 항목을 저장", e) };
  }
  refresh();
  // 절차 정보 칸이 DB에 아직 없으면(마이그레이션 전) 나머지만 저장된다 — 무엇이 안 됐는지 그대로 알린다
  if (skippedNew) {
    return {
      ok: true,
      warn: true,
      message: "국가·사유·서류는 저장했습니다. 절차 정보 4칸은 DB에 아직 칸이 없어 저장하지 못했습니다 — 관리자가 마이그레이션(20261124000000)을 실행해야 합니다.",
    };
  }
  return { ok: true, message: "정리 항목을 저장했습니다." };
}

export async function saveWorkflow(intakeId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireStaff();
  if (!isUuid(intakeId)) return { ok: false, message: "잘못된 요청입니다." };

  // 담당자 칸이 잠긴 폼(남이 맡은 사건을 실무자가 볼 때)은 assignee_id를 보내지 않는다 — 그때는 배정을 건드리지 않는다 (ADR-041)
  const assignee = formData.get("assignee_id");
  const { value, error } = parseWorkflowInput({
    status: formData.get("status"),
    ...(assignee === null ? {} : { assignee_id: assignee }),
    is_detained: formData.get("is_detained") === "on",
  });
  if (error || !value) return { ok: false, message: error ?? "입력값을 확인하세요." };

  try {
    await updateWorkflow(intakeId, value);
  } catch (e) {
    // 배정 권한 때문에 DB가 거절했으면 그 뜻을 그대로 알린다
    return { ok: false, message: assignmentDenied(e) ?? failMessage("진행 상태를 저장", e) };
  }
  refresh();
  return { ok: true, message: "진행 상태를 저장했습니다." };
}

export async function requestInfo(intakeId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireStaff();
  if (!isUuid(intakeId)) return { ok: false, message: "잘못된 요청입니다." };

  const { value, error } = parseInfoRequestInput(formData.getAll("items"), formData.get("message"));
  if (error || !value) return { ok: false, message: error ?? "입력값을 확인하세요." };

  try {
    await createInfoRequest(intakeId, value);
  } catch (e) {
    return { ok: false, message: failMessage("보완 요청을 기록", e) };
  }
  refresh();
  return { ok: true, message: "보완 요청을 기록했습니다. 상태가 '보완 요청'으로 바뀌었습니다." };
}

export async function closeInfoRequest(requestId: string) {
  const user = await requireStaff();
  await resolveInfoRequest(requestId, user.id);
  refresh();
}
