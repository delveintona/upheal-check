"use server";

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

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
