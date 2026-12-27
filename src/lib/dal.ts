import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import type { Role, StaffUser } from "./types";

export type SessionUser = StaffUser & { role: Role };

const ROLES = ["staff", "applicant", "pending", "rejected"] as const satisfies readonly Role[];

type AuthResult =
  | { ok: true; user: SessionUser }
  | { ok: false; reason: "signed_out" | "no_profile" };

// 요청당 1회만 조회. 페이지·라우트 핸들러·Server Action 모두 이 함수를 거친다.
export const getSessionUser = cache(async (): Promise<AuthResult> => {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, reason: "signed_out" };

  // 본인 행은 어느 역할이든 읽힌다. 단체 이름은 공개 정보라 승인 대기 계정도 읽는다 (ADR-041)
  const { data: profile } = await supabase
    .from("profiles")
    .select("name, role, org_id, is_admin, org:organizations(name)")
    .eq("id", auth.user.id)
    .maybeSingle();
  if (!profile) return { ok: false, reason: "no_profile" };

  const role = (ROLES as readonly string[]).includes(profile.role as string) ? (profile.role as Role) : "applicant";
  // PostgREST는 관계를 객체나 배열로 돌려준다 — 어느 쪽이든 이름만 꺼낸다
  const org = (Array.isArray(profile.org) ? profile.org[0] : profile.org) as { name?: string } | null | undefined;
  return {
    ok: true,
    user: {
      id: auth.user.id,
      name: profile.name || (role === "applicant" ? "신청자" : "실무자"),
      email: auth.user.email ?? null,
      role,
      orgId: (profile.org_id as string | null) ?? null,
      orgName: org?.name ?? null,
      // 관리자는 실무자만 (DB check와 같은 뜻)
      isAdmin: role === "staff" && profile.is_admin === true,
    },
  };
});

export async function checkStaff(): Promise<
  { ok: true; user: SessionUser } | { ok: false; reason: "signed_out" | "forbidden" }
> {
  const result = await getSessionUser();
  if (!result.ok) return { ok: false, reason: result.reason === "signed_out" ? "signed_out" : "forbidden" };
  if (result.user.role !== "staff") return { ok: false, reason: "forbidden" };
  return result;
}

// 역할마다 로그인 뒤 처음 가는 화면. 승인 대기·거절 계정은 안내 화면만 본다 (ADR-041)
export function homeFor(role: Role) {
  if (role === "staff") return "/dashboard"; // 로그인하면 현황(대시보드)부터 본다 (ADR-051)
  if (role === "pending" || role === "rejected") return "/pending";
  return "/apply";
}

export async function requireStaff(): Promise<SessionUser> {
  const result = await getSessionUser();
  if (!result.ok) redirect(result.reason === "signed_out" ? "/" : "/forbidden");
  if (result.user.role !== "staff") redirect(homeFor(result.user.role));
  return result.user;
}

export async function requireApplicant(): Promise<SessionUser> {
  const result = await getSessionUser();
  if (!result.ok) redirect(result.reason === "signed_out" ? "/" : "/forbidden");
  if (result.user.role !== "applicant") redirect(homeFor(result.user.role));
  return result.user;
}
