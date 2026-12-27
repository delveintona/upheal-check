import "server-only";
import { createClient } from "./supabase/server";
import { isUuid } from "./intakes";

// 사건에 올린 문서 (ADR-066) — Supabase Storage 비공개 버킷 intake-files + intake_files 표.
// 가상·비식별 파일만. 한 파일 4MB(앱 서버 요청 한도). 지우기·고치기는 만들지 않는다.

export const BUCKET = "intake-files";
export const MAX_BYTES = 4 * 1024 * 1024;
export const MAX_FILES = 10; // 한 번에 올리는 파일 수

// drive_id: 드라이브에 올린 문서면 그 파일 ID (열 때는 드라이브에서 받는다), 사이트 보관 문서면 없음 (ADR-069)
export type CaseFile = { id: string; name: string; size: number; mime: string | null; question_id: string | null; created_at: string; drive_id?: string };

// 표·버킷이 아직 없다(마이그레이션 전)
const notReady = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /intake_files|does not exist|Bucket not found/i.test(e.message ?? ""));

const safeName = (n: string) =>
  n
    .normalize("NFC")
    .replace(/[\/:*?"<>|\u0000-\u001f]/g, "_")
    .slice(0, 150) || "file";

export async function listCaseFiles(intakeId: string): Promise<{ files: CaseFile[]; ready: boolean }> {
  if (!isUuid(intakeId)) return { files: [], ready: true };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("intake_files")
    .select("id, name, size, mime, question_id, created_at, path")
    .eq("intake_id", intakeId)
    .order("created_at", { ascending: true });
  if (notReady(error)) return { files: [], ready: false };
  if (error) throw new Error(`파일 목록 조회 실패: ${error.message}`);
  const files = (data ?? []).map((r) => {
    const { path, ...rest } = r as CaseFile & { path: string };
    return path.startsWith("drive/") ? { ...rest, drive_id: path.slice(6) } : rest;
  });
  return { files, ready: true };
}

export type UploadResult = { ok: true; saved: CaseFile[] } | { ok: false; message: string; saved: CaseFile[] };

export async function uploadCaseFiles(
  intakeId: string,
  orgId: string | null,
  userId: string,
  files: File[],
  questionId: string | null,
): Promise<UploadResult> {
  if (!isUuid(intakeId) || !orgId) return { ok: false, message: "잘못된 요청입니다.", saved: [] };
  if (files.length === 0) return { ok: false, message: "올릴 파일을 고르세요.", saved: [] };
  if (files.length > MAX_FILES) return { ok: false, message: `한 번에 ${MAX_FILES}개까지 올릴 수 있습니다.`, saved: [] };
  const big = files.find((f) => f.size > MAX_BYTES);
  if (big) return { ok: false, message: `${big.name}: 한 파일은 4MB까지 올릴 수 있습니다.`, saved: [] };
  if (questionId !== null && !/^Q\d{2}$/.test(questionId)) return { ok: false, message: "잘못된 문항입니다.", saved: [] };

  const supabase = await createClient();
  const saved: CaseFile[] = [];
  for (const f of files) {
    const id = crypto.randomUUID();
    const path = `${orgId}/${intakeId}/${id}-${safeName(f.name)}`;
    const up = await supabase.storage.from(BUCKET).upload(path, f, { contentType: f.type || undefined, upsert: false });
    if (up.error) {
      console.error("[파일 올리기]", up.error.message);
      return { ok: false, message: notReady(up.error) ? "파일 보관 기능이 아직 준비되지 않았습니다 (관리자 문의 — 마이그레이션 실행)." : `${f.name}: 올리지 못했습니다.`, saved };
    }
    const { data, error } = await supabase
      .from("intake_files")
      .insert({ id, intake_id: intakeId, path, name: f.name.slice(0, 255), size: f.size, mime: f.type || null, question_id: questionId, uploaded_by: userId })
      .select("id, name, size, mime, question_id, created_at")
      .single();
    if (error) {
      console.error("[파일 정보 저장]", error.message);
      await supabase.storage.from(BUCKET).remove([path]); // 정보가 없는 파일이 남지 않게
      return { ok: false, message: `${f.name}: 저장하지 못했습니다.`, saved };
    }
    saved.push(data as CaseFile);
  }
  return { ok: true, saved };
}

// 내려받기용 짧은 주소 (60초). 파일 정보를 읽을 수 있는 같은 단체 사람만 만들어진다 (RLS)
export async function fileLink(intakeId: string, fileId: string): Promise<string | null> {
  if (!isUuid(intakeId) || !isUuid(fileId)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("intake_files").select("path, name").eq("id", fileId).eq("intake_id", intakeId).maybeSingle();
  if (!data || (data.path as string).startsWith("drive/")) return null; // 드라이브 문서는 드라이브에서 연다
  const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrl(data.path as string, 60, { download: false });
  return signed?.signedUrl ?? null;
}

// 드라이브에 올린 문서의 기록 — 파일은 드라이브에 있고 여기에는 이름·크기와 드라이브 파일 ID만 남긴다 (path = drive/<ID>)
export async function recordDriveFile(
  intakeId: string,
  userId: string,
  file: { id: string; name: string; size: number; mime: string | null },
): Promise<CaseFile | null> {
  if (!isUuid(intakeId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("intake_files")
    .insert({ intake_id: intakeId, path: `drive/${file.id}`, name: file.name.slice(0, 255), size: file.size, mime: file.mime, question_id: null, uploaded_by: userId })
    .select("id, name, size, mime, question_id, created_at")
    .single();
  if (error) {
    console.error("[드라이브 문서 기록]", error.message); // 올리기는 이미 됐다 — 기록이 안 남아도 화면에는 알린다
    return null;
  }
  return { ...(data as CaseFile), drive_id: file.id };
}
