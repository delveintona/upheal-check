import "server-only";
import { createClient } from "./supabase/server";
import { isUuid } from "./intakes";

// 단체 · 실무자 가입 신청 (ADR-041). 승인·거절은 DB 함수(security definer)로만 한다 — 표에 직접 쓰지 않는다.

export type Organization = { id: string; name: string };

// 단체 이름은 공개 정보라 로그인 전(가입 신청 화면)에도 읽힌다.
export async function listOrganizations(): Promise<Organization[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("organizations").select("id, name").order("name");
  if (error) throw new Error(`단체 목록 조회 실패: ${error.message}`);
  return (data ?? []).map((r) => ({ id: r.id as string, name: r.name as string }));
}

export type StaffRequest = { id: string; name: string; requested_on: string };

// 우리 단체의 승인 대기 신청. RLS(profiles_select_org)가 같은 단체 사람만 보여 준다 — 관리자 화면에서만 부른다.
// 이메일은 profiles에 없어(auth.users) 보이지 않는다. 이름과 신청 날짜로 확인한다.
export async function listStaffRequests(): Promise<StaffRequest[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, name, created_at")
    .eq("role", "pending")
    .order("created_at", { ascending: true });
  if (error) throw new Error(`가입 신청 조회 실패: ${error.message}`);
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" });
  return (data ?? []).map((r) => ({
    id: r.id as string,
    name: (r.name as string) || "이름 없음",
    requested_on: day.format(new Date(r.created_at as string)),
  }));
}

export async function decideStaffRequest(userId: string, approve: boolean) {
  if (!isUuid(userId)) throw new Error("잘못된 계정 ID입니다");
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_staff_request", { p_user: userId, p_approve: approve });
  if (error) throw new Error(`가입 신청 처리 실패: ${error.message}`);
}

// ------------------------------------------------------------
// 단체별 구글 드라이브 폴더 (ADR-041)
// 폴더 ID만 DB에 둔다. 구글 키는 Edge Function Secrets에만 있고 앱은 읽지 못한다.
// ------------------------------------------------------------

export type DriveSettings = { orgCode: string | null; folderId: string | null };

// 우리 단체의 코드와 연결한 폴더. org_drive_folders는 자기 단체 행만 읽힌다(RLS).
export async function getDriveSettings(orgId: string | null): Promise<DriveSettings> {
  if (!orgId) return { orgCode: null, folderId: null };
  const supabase = await createClient();
  const [org, folder] = await Promise.all([
    supabase.from("organizations").select("code").eq("id", orgId).maybeSingle(),
    supabase.from("org_drive_folders").select("folder_id").eq("org_id", orgId).maybeSingle(),
  ]);
  if (org.error ?? folder.error) throw new Error(`드라이브 설정 조회 실패: ${(org.error ?? folder.error)!.message}`);
  return { orgCode: (org.data?.code as string | undefined) ?? null, folderId: (folder.data?.folder_id as string | undefined) ?? null };
}

// 관리자가 자기 단체의 폴더를 정한다. 빈 값이면 연결을 끊는다 (set_drive_folder — 관리자인지는 DB 함수가 본다)
export async function setDriveFolder(folderId: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_drive_folder", { p_folder: folderId });
  if (error) throw new Error(`드라이브 폴더 저장 실패: ${error.message}`);
}
