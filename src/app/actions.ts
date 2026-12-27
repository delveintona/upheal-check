"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { homeFor } from "@/lib/dal";
import type { Role } from "@/lib/types";
import { isUuid } from "@/lib/intakes";

export type SignInState = { error: string | null };
export type SignUpState = { error: string | null; done: boolean };

export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "이메일과 비밀번호를 입력하세요." };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) return { error: "이메일 또는 비밀번호가 올바르지 않습니다." };

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user.id).maybeSingle();
  // 실무자 → 배정된 사건, 승인 대기·거절 → 안내 화면, 그 외 → 신청 화면 (ADR-041)
  redirect(homeFor((profile?.role as Role | undefined) ?? "applicant"));
}

// 신청자 가입. 포털 스위치가 꺼져 있으면 가입 자체를 받지 않는다. (ADR-008)
export async function signUp(_prev: SignUpState, formData: FormData): Promise<SignUpState> {
  const supabase = await createClient();
  const { data: settings } = await supabase.from("app_settings").select("applicant_portal_enabled").maybeSingle();
  if (settings?.applicant_portal_enabled !== true) {
    return { error: "신청자 가입은 아직 열리지 않았습니다.", done: false };
  }

  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || password.length < 8) {
    return { error: "이메일과 8자 이상의 비밀번호를 입력하세요. / Enter an email and a password of 8+ characters.", done: false };
  }
  if (String(formData.get("password_confirm") ?? "") !== password) {
    return { error: "비밀번호와 비밀번호 확인이 서로 다릅니다. / The passwords do not match.", done: false };
  }

  // 이름은 받지 않는다 — 실명 수집 최소화
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) return { error: "가입하지 못했습니다. 잠시 후 다시 시도하세요. / Sign-up failed. Please try again.", done: false };
  if (data.session) redirect("/apply");
  return { error: null, done: true }; // 이메일 확인이 필요한 경우
}

// 실무자 가입 신청 (ADR-041). 가입할 때 고른 단체(options.data.org_id)가 실제로 있으면 DB 트리거(handle_new_user)가
// "승인 대기"로 만든다 — 그 단체 관리자가 승인하기 전에는 아무 자료도 볼 수 없다. 신청자 포털 스위치와는 상관없다.
export async function requestStaffAccount(_prev: SignUpState, formData: FormData): Promise<SignUpState> {
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const orgId = String(formData.get("org_id") ?? "");

  if (!name || name.length > 40) return { error: "이름을 40자 안으로 입력하세요.", done: false };
  if (!email || password.length < 8) return { error: "이메일과 8자 이상의 비밀번호를 입력하세요.", done: false };
  if (String(formData.get("password_confirm") ?? "") !== password) {
    return { error: "비밀번호와 비밀번호 확인이 서로 다릅니다.", done: false };
  }
  if (!isUuid(orgId)) return { error: "소속 단체를 고르세요.", done: false };

  // 없는 단체로 가입하면 트리거가 신청자 계정으로 만들어 버린다 — 먼저 확인한다
  const supabase = await createClient();
  const { data: org } = await supabase.from("organizations").select("id").eq("id", orgId).maybeSingle();
  if (!org) return { error: "고른 단체를 찾을 수 없습니다. 다시 골라 주세요.", done: false };

  const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { name, org_id: orgId } } });
  if (error) {
    console.error("[실무자 가입 신청]", error.message);
    return { error: "가입을 신청하지 못했습니다. 잠시 뒤 다시 시도하세요.", done: false };
  }
  if (data.session) redirect("/pending");
  return { error: null, done: true }; // 이메일 확인이 필요한 경우
}

// 구글 로그인 (ADR-064). 기본 범위(openid email profile)만 쓴다 — 드라이브 권한·토큰 저장은 하지 않는다.
// intent=staff: /join에서 눌렀을 때. 콜백이 신청자 계정을 단체 고르는 화면(/join/org)으로 보내도록 쿠키에 표시한다.
export async function signInWithGoogle(formData: FormData) {
  const intent = String(formData.get("intent") ?? "") === "staff" ? "staff" : "login";

  // 돌아올 주소: 지금 접속한 주소 + /auth/callback. 실제 허용 여부는 Supabase Redirect URLs가 다시 거른다.
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) redirect("/?error=google");
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");

  const cookieStore = await cookies();
  if (intent === "staff") {
    cookieStore.set("apro_oauth_intent", "staff", { httpOnly: true, sameSite: "lax", secure: proto === "https", path: "/auth", maxAge: 600 });
  } else {
    cookieStore.delete({ name: "apro_oauth_intent", path: "/auth" });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${proto}://${host}/auth/callback`, queryParams: { prompt: "select_account" } },
  });
  if (error || !data.url) {
    console.error("[구글 로그인]", error?.message);
    redirect("/?error=google");
  }
  redirect(data.url);
}

// 구글로 들어온 신청자가 실무자 가입을 신청한다 — 고른 단체의 '승인 대기'가 될 뿐, 관리자 승인 전에는 아무것도 볼 수 없다 (ADR-064)
export async function requestStaffAccess(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const orgId = String(formData.get("org_id") ?? "");
  if (!isUuid(orgId)) return { error: "소속 단체를 고르세요." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("request_staff_access", { p_org: orgId });
  if (error) {
    console.error("[실무자 가입 신청(구글)]", error.message);
    // 우리가 만든 함수의 안내 문구(check_violation·insufficient_privilege)만 그대로 보인다
    const ours = error.code === "23514" || error.code === "42501";
    return { error: ours ? error.message : "신청하지 못했습니다. 잠시 뒤 다시 시도하세요." };
  }
  redirect("/pending");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
