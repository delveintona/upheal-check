"use server";

import { refresh } from "next/cache";
import { requireStaff } from "@/lib/dal";
import { failMessage } from "@/lib/errors";
import { isUuid } from "@/lib/intakes";
import { DRIVE_FOLDER_ID, driveFolderIdOf } from "@/lib/drive-folder";
import { decideStaffRequest, setDriveFolder } from "@/lib/organizations";

export type AdminState = { ok: boolean; message: string | null };

// Server Action은 공개 엔드포인트다 — 매번 실무자·관리자를 다시 확인한다. 최종 판단은 DB 함수가 한다 (ADR-041).

// 가입 신청 승인·거절 — 우리 단체의 승인 대기 계정만 (decide_staff_request)
export async function decideRequest(userId: string, approve: boolean): Promise<AdminState> {
  const user = await requireStaff();
  if (!user.isAdmin) return { ok: false, message: "관리자만 가입 신청을 처리할 수 있습니다." };
  if (!isUuid(userId)) return { ok: false, message: "잘못된 요청입니다." };
  try {
    await decideStaffRequest(userId, approve);
  } catch (e) {
    if (e instanceof Error && e.message.includes("승인 대기 중인 신청이 아닙니다")) {
      refresh();
      return { ok: false, message: "이미 처리된 신청입니다." };
    }
    return { ok: false, message: failMessage("가입 신청을 처리", e) };
  }
  refresh();
  return { ok: true, message: approve ? "승인했습니다." : "거절했습니다." };
}

// 단체의 구글 드라이브 폴더 연결 — 폴더 주소나 ID를 받아 ID만 저장한다. 빈 값이면 연결을 끊는다 (set_drive_folder)
export async function saveDriveFolder(_prev: AdminState, formData: FormData): Promise<AdminState> {
  const user = await requireStaff();
  if (!user.isAdmin) return { ok: false, message: "관리자만 드라이브 폴더를 바꿀 수 있습니다." };

  const folderId = driveFolderIdOf(String(formData.get("folder") ?? ""));
  if (folderId && !DRIVE_FOLDER_ID.test(folderId)) {
    return { ok: false, message: "폴더 주소나 폴더 ID를 다시 확인하세요. 구글 드라이브에서 폴더를 연 주소를 그대로 붙여 넣으면 됩니다." };
  }
  try {
    await setDriveFolder(folderId);
  } catch (e) {
    if (e instanceof Error && e.message.includes("다른 단체가 이미 연결한 폴더입니다")) {
      return { ok: false, message: "다른 단체가 이미 연결한 폴더입니다." };
    }
    return { ok: false, message: failMessage("드라이브 폴더를 저장", e) };
  }
  refresh();
  return { ok: true, message: folderId ? "드라이브 폴더를 연결했습니다." : "드라이브 폴더 연결을 끊었습니다." };
}
