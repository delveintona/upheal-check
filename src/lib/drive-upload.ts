import "server-only";
import { DriveLinkError, driveLink, uploadAsUser, userAccessToken } from "./drive-user";
import { uploadToDrive } from "./intake-import";
import { createClient } from "./supabase/server";

// 서류·접수 사건을 드라이브에 올리는 한 길 (ADR-069·070·071):
//   내 구글 드라이브를 연결한 실무자 → 본인 계정 권한으로 (그 계정이 연결 폴더의 편집자여야 한다)
//   연결하지 않은 실무자 → 단체 서비스 계정으로 (함수 intake-import)
// 연결했는데 실패하면 서비스 계정으로 몰래 바꾸지 않고 이유를 그대로 알린다 — 누구 권한으로 올라가는지 헷갈리지 않게.
export async function uploadCaseFile(
  user: { id: string; orgId: string | null },
  caseNo: string,
  file: File,
  section: "extra" | "intake" = "extra",
): Promise<{ id: string; name: string; where: string; by: "user" | "service" }> {
  let token: string | null = null;
  try {
    token = await userAccessToken(user.id);
  } catch (e) {
    if (e instanceof DriveLinkError) throw e;
  }
  if (token && user.orgId) {
    const supabase = await createClient();
    const { data } = await supabase.from("org_drive_folders").select("folder_id").eq("org_id", user.orgId).maybeSingle();
    if (typeof data?.folder_id !== "string" || !data.folder_id.trim()) throw new DriveLinkError("구글 드라이브가 연결되지 않았습니다 (관리자가 설정에서 폴더를 연결해야 합니다).");
    const link = await driveLink(user.id);
    return { ...(await uploadAsUser(token, data.folder_id, caseNo, file, section, link.email)), by: "user" };
  }
  return { ...(await uploadToDrive(caseNo, file, section)), by: "service" };
}
