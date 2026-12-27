import "server-only";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { isHangulFile } from "./doc-kinds";
import { createClient } from "./supabase/server";

// 파일 읽기·구글 드라이브는 Supabase Edge Function `intake-import`가 맡는다 (supabase/functions/intake-import, ADR-019).
// 앱은 로그인한 사용자 세션으로 함수를 부르기만 한다 — 구글 키는 앱에 없다.

export const ACCEPT = ".pdf,.docx,.hwp,.hwpx,.txt,.csv";

// caseNo: 드라이브 01_접수 아래 사건 폴더 이름(= 접수번호). 연결 폴더 바로 아래 파일은 null (ADR-024)
export type DriveFile = { id: string; name: string; mimeType: string; modifiedTime: string | null; caseNo: string | null };
export type ReadResult = { texts: { source: string; text: string; row?: { h: string; v: string }[] }[]; errors: { source: string; error: string }[] };
// allFormats: 이 단체는 드라이브의 모든 형식을 확인 대기에 올린다 (게스트, ADR-067) — 함수가 정해 알려 준다
export type DriveList = { configured: false } | { configured: true; files: DriveFile[]; allFormats?: boolean };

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

// 드라이브 목록은 한 번 부르는 데 3~16초가 걸린다(함수가 폴더를 단계마다 훑는다). 위쪽 새 파일 확인·확인 대기·사건 상세의 파일 이름이
// 모두 같은 목록을 쓰므로, 사용자별로 1분 동안 한 번만 부르고 같이 쓴다(동시에 부르면 한 번만, 실패는 기억하지 않음).
// 사용자별로 나눠 두는 이유: 단체마다 폴더가 다를 수 있어 다른 사람의 목록이 섞이면 안 된다 (ADR-041).
// 위쪽 새로고침은 `dropDriveListCache`로 비우고 다시 부른다. 서버 메모리에만 두며 저장하지 않는다.
const LIST_TTL_MS = 60_000;
// 경로(페이지·/api)마다 이 파일이 따로 묶여 올라올 수 있어서 globalThis에 둔다 — 그래야 위쪽 확인과 확인 대기 화면이 같은 기억을 쓴다
type ListCache = Map<string, { at: number; promise: Promise<DriveList> }>;
const globalCache = globalThis as typeof globalThis & { __aproDriveListCache?: ListCache };
const listCache: ListCache = (globalCache.__aproDriveListCache ??= new Map());

export function dropDriveListCache() {
  listCache.clear();
}

async function cachedList(): Promise<DriveList> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const key = data?.claims?.sub ?? "anon";
  const now = Date.now();
  const hit = listCache.get(key);
  if (hit && now - hit.at < LIST_TTL_MS) return hit.promise;
  for (const [k, v] of listCache) if (now - v.at >= LIST_TTL_MS) listCache.delete(k); // 오래된 것은 치운다
  const promise = invoke<DriveList>({ action: "list" });
  listCache.set(key, { at: now, promise });
  promise.catch(() => {
    if (listCache.get(key)?.promise === promise) listCache.delete(key);
  });
  return promise;
}

// 사건 상세의 서류 체크용 — 거르지 않은 전체 목록(스캔본·사진 포함). 이름만 쓰고 읽지는 않는다.
export async function listDriveAll(): Promise<DriveList> {
  return cachedList();
}

// 드라이브에는 인테이크 폼을 모두 두되, 확인 대기로는 한글(hwp·hwpx)만 가져온다 — 스캔본·사진은 흐려 읽지 못한다 (ADR-042)
// 단, 함수가 allFormats라고 알려 준 단체(게스트)는 형식으로 거르지 않는다 (ADR-067).
export async function listDrive(): Promise<DriveList> {
  const list = await cachedList();
  if (!list.configured || list.allFormats) return list;
  return { configured: true, files: list.files.filter((f) => isHangulFile(f.name)) };
}

// 사이트에서 올린 서류를 드라이브 사건 폴더로 (ADR-069) — 함수가 호출자 단체의 연결 폴더에 넣는다. 서비스 계정이 그 폴더의 편집자여야 한다.
export type DriveUpload = { ok: true; id: string; name: string; where: string };
export function uploadToDrive(caseNo: string, file: File, section: "extra" | "intake" = "extra") {
  const form = new FormData();
  form.append("action", "upload");
  if (section === "intake") form.append("section", "intake"); // 접수한 사건 자체는 '인테이크 원본'에 (ADR-070)
  form.append("caseNo", caseNo);
  form.append("file", file, file.name);
  return invoke<DriveUpload>(form);
}
