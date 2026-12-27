import { NextResponse, type NextRequest } from "next/server";
import { checkStaff } from "@/lib/dal";
import { disconnectDrive } from "@/lib/drive-user";

// POST /api/google-drive/disconnect — 내 구글 드라이브 연결 해제 (ADR-071). 저장한 토큰을 지운다. 구글 쪽 권한은 구글 계정 설정에서도 지울 수 있다.
export async function POST(request: NextRequest) {
  const auth = await checkStaff();
  if (!auth.ok) return NextResponse.redirect(new URL("/", request.url), 303);
  await disconnectDrive(auth.user.id);
  return NextResponse.redirect(new URL("/settings?drive=disconnected", request.url), 303);
}
