import { NextResponse, type NextRequest } from "next/server";
import { checkStaff } from "@/lib/dal";
import { exchangeCode, saveRefreshToken } from "@/lib/drive-user";

// GET /api/google-drive/callback — 구글이 돌려보내는 곳 (ADR-071). state를 쿠키와 맞춰 보고, 코드를 토큰으로 바꿔 암호화해 저장한다.
export async function GET(request: NextRequest) {
  const done = (q: string) => {
    const res = NextResponse.redirect(new URL(`/settings?drive=${q}`, request.url));
    res.cookies.delete({ name: "apro_gd_state", path: "/api/google-drive" });
    return res;
  };
  const auth = await checkStaff();
  if (!auth.ok) return NextResponse.redirect(new URL("/", request.url));

  const params = request.nextUrl.searchParams;
  const state = params.get("state");
  const code = params.get("code");
  if (params.get("error") || !code) return done("denied");
  if (!state || state !== request.cookies.get("apro_gd_state")?.value) return done("error");

  try {
    const { refreshToken, email } = await exchangeCode(code, `${request.nextUrl.origin}/api/google-drive/callback`);
    // 리프레시 토큰은 처음 동의할 때만 온다 — 없으면 예전 연결을 풀고 다시 하도록 안내한다
    if (!refreshToken) return done("norefresh");
    await saveRefreshToken(auth.user.id, refreshToken, email);
    return done("connected");
  } catch (e) {
    console.error("[내 드라이브 연결]", (e as Error).message);
    return done("error");
  }
}
