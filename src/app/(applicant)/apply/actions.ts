"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { requireApplicant } from "@/lib/dal";
import { respondToRequest, saveDraft, submitIntake } from "@/lib/applicant";
import { readAnswers } from "@/lib/completeness";
import { isUuid } from "@/lib/intakes";

export type ApplicantFormState = { ok: boolean; message: string | null };

// Server Action은 공개 엔드포인트 — 매번 신청자 권한을 확인한다. 포털 스위치는 DB가 다시 확인한다.

export async function saveDraftAction(_prev: ApplicantFormState, formData: FormData): Promise<ApplicantFormState> {
  const user = await requireApplicant();
  try {
    await saveDraft(readAnswers(formData), user.id);
  } catch {
    return { ok: false, message: "저장하지 못했습니다. / Could not save." };
  }
  return { ok: true, message: "임시 저장했습니다. / Draft saved." };
}

export async function submitAction(_prev: ApplicantFormState, formData: FormData): Promise<ApplicantFormState> {
  await requireApplicant();
  if (formData.get("confirm") !== "on") {
    return {
      ok: false,
      message: "제출 전 확인란에 체크해 주세요. / Please tick the confirmation box before submitting.",
    };
  }

  let caseNo: string;
  try {
    caseNo = await submitIntake(readAnswers(formData));
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  redirect(`/apply?submitted=${encodeURIComponent(caseNo)}`);
}

export async function respondAction(
  requestId: string,
  _prev: ApplicantFormState,
  formData: FormData,
): Promise<ApplicantFormState> {
  await requireApplicant();
  if (!isUuid(requestId)) return { ok: false, message: "잘못된 요청입니다. / Invalid request." };

  const text = String(formData.get("response") ?? "");
  if (!text.trim()) return { ok: false, message: "답변을 적어 주세요. / Please write your answer." };

  try {
    await respondToRequest(requestId, text);
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  refresh();
  return { ok: true, message: "답변을 보냈습니다. / Answer sent." };
}
