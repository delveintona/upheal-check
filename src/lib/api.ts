import "server-only";
import { NextResponse } from "next/server";
import { checkStaff } from "./dal";
import type { StaffUser } from "./types";

// 라우트 핸들러 공통: staff 확인 후 사용자 또는 401/403 응답을 돌려준다.
export async function staffOrResponse(): Promise<{ user: StaffUser } | { response: NextResponse }> {
  const auth = await checkStaff();
  if (auth.ok) return { user: auth.user };
  return {
    response: NextResponse.json(
      { error: auth.reason === "signed_out" ? "로그인이 필요합니다" : "권한이 없습니다" },
      { status: auth.reason === "signed_out" ? 401 : 403 },
    ),
  };
}

export async function readJsonObject(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();
    return body && typeof body === "object" && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}
