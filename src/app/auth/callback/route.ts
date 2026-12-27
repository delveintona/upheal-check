import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { homeFor } from "@/lib/dal";
import type { Role } from "@/lib/types";

// 구글 로그인이 끝나고 돌아오는 곳 (ADR-064). 코드를 세션으로 바꾼 뒤 역할에 맞는 화면으로 보낸다.
// 이동할 곳은 요청에서 받지 않는다(오픈 리다이렉트 방지) — 역할과 아래 쿠키 표시로만 정한다.
export async function GET(request: NextRequest) {
  const url = request.nextUrl.clone();
  url.search = "";
  const fail = () => {
    url.pathname = "/";
    url.search = "?error=google";
    return NextResponse.redirect(url);
  };

  const code = request.nextUrl.searchParams.get("code");
  if (!code) return fail();

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    console.error("[구글 로그인 콜백]", error.message);
    return fail();
  }

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return fail();
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", auth.user.id).maybeSingle();
  const role = (profile?.role as Role | undefined) ?? "applicant";

  // /join의 "구글로 신청"에서 왔고 아직 신청자 계정이면 단체 고르는 화면으로
  const cookieStore = await cookies();
  const staffIntent = cookieStore.get("apro_oauth_intent")?.value === "staff";
  cookieStore.delete({ name: "apro_oauth_intent", path: "/auth" });

  url.pathname = staffIntent && role === "applicant" ? "/join/org" : homeFor(role);
  return NextResponse.redirect(url);
}
