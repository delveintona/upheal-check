import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// 앱 설치 파일(manifest·서비스 워커·아이콘·오프라인 안내)은 로그인 전에도 받아야 한다 (ADR-031)
// /join: 실무자 가입 신청 (ADR-041)
const PUBLIC_PATHS = ["/login", "/signup", "/join", "/auth", "/orgs", "/welcome", "/about", "/activities", "/manifest.webmanifest", "/sw.js", "/offline.html", "/icons/"];

// 세션 쿠키 갱신 + 비로그인 사용자를 로그인 화면으로 보낸다.
// 최종 권한 판단(staff 여부)은 DAL과 RLS가 한다. 여기는 1차 관문일 뿐.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
          Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
        },
      },
    },
  );

  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims);
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/api/")) return response;

  // 첫 화면(히어로, 로그인 폼 포함)은 로그인 전 전용 — 로그인한 사용자는 바로 업무 화면으로.
  // /login은 예전 주소로, 같은 첫 화면을 보여 준다.
  if (pathname === "/" || pathname === "/login") {
    if (!signedIn) return response;
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  const isPublic = PUBLIC_PATHS.some((p) => pathname.startsWith(p));
  if (!signedIn && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/"; // 로그인 폼이 있는 첫 화면
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  // 앱 설치 파일(sw.js·manifest·오프라인 안내, ADR-031)과 글자 인식 엔진 파일(/ocr/, ADR-032)은 세션을 볼 필요가 없어 건너뛴다
  matcher: ["/((?!_next/static|_next/image|favicon.ico|ocr/|sw\.js|manifest\.webmanifest|offline\.html|.*\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
