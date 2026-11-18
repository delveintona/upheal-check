import "server-only";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { isHangulFile } from "./doc-kinds";
import { createClient } from "./supabase/server";

// 파일 읽기·구글 드라이브는 Supabase Edge Function `intake-import`가 맡는다 (supabase/functions/intake-import, ADR-019).
// 앱은 로그인한 사용자 세션으로 함수를 부르기만 한다 — 구글 키는 앱에 없다.

export const ACCEPT = ".pdf,.docx,.hwp,.hwpx,.txt,.csv";

// caseNo: 드라이브 01_접수 아래 사건 폴더 이름(= 접수번호). 연결 폴더 바로 아래 파일은 null (ADR-024)
export type DriveFile = { id: string; name: string; mimeType: string; modifiedTime: string | null; caseNo: string | null };
export type ReadResult = { texts: { source: string; text: string }[]; errors: { source: string; error: string }[] };
export type DriveList = { configured: false } | { configured: true; files: DriveFile[] };

const FUNCTION = "intake-import";

async function invoke<T>(body: FormData | Record<string, unknown>): Promise<T> {
  const supabase = await createClient();
  const { data, error } = await supabase.functions.invoke<T>(FUNCTION, { body });
  if (!error) return data as T;

  if (error instanceof FunctionsHttpError) {
    const res = error.context as Response;
    if (res.status === 404) throw new Error("파일 읽기 함수가 아직 배포되지 않았습니다 (관리자 문의)");
    const detail = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(detail?.error ?? `파일 읽기 함수 오류 (${res.status})`);
  }
  throw new Error(`파일 읽기 함수에 연결하지 못했습니다: ${error.message}`);
}

export function readUploads(form: FormData) {
  return invoke<ReadResult>(form);
}

export function readDriveFiles(driveIds: string[]) {
  return invoke<ReadResult>({ action: "read", driveIds });
}

// 사건 상세의 서류 체크용 — 거르지 않은 전체 목록(스캔본·사진 포함). 이름만 쓰고 읽지는 않는다.
export async function listDriveAll(): Promise<DriveList> {
  return invoke<DriveList>({ action: "list" });
}

// 드라이브에는 인테이크 폼을 모두 두되, 확인 대기로는 한글(hwp·hwpx)만 가져온다 — 스캔본·사진은 흐려 읽지 못한다 (ADR-042)
export async function listDrive(): Promise<DriveList> {
  const list = await invoke<DriveList>({ action: "list" });
  return list.configured ? { configured: true, files: list.files.filter((f) => isHangulFile(f.name)) } : list;
}
