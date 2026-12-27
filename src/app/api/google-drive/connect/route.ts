import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { checkStaff } from "@/lib/dal";
import { DRIVE_SCOPE, driveConnectReady, oauthConfig } from "@/lib/drive-user";

// GET /api/google-drive/connect — 내 구글 드라이브 연결 시작 (ADR-071). 구글 동의 화면으로 보낸다. 로그인한 승인 실무자만.
export async function GET(request: NextRequest) {
  const auth = await checkStaff();
  if (!auth.ok) return NextResponse.redirect(new URL("/", request.url));
  const cfg = oauthConfig();
  if (!cfg || !driveConnectReady()) return NextResponse.redirect(new URL("/settings?drive=notready", request.url));

  const state = randomBytes(16).toString("hex");
  const redirect = `${request.nextUrl.origin}/api/google-drive/callback`;
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: cfg.id,
    redirect_uri: redirect,
    response_type: "code",
    scope: DRIVE_SCOPE,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  }).toString();
  const res = NextResponse.redirect(url);
  res.cookies.set("apro_gd_state", state, { httpOnly: true, secure: request.nextUrl.protocol === "https:", sameSite: "lax", path: "/api/google-drive", maxAge: 600 });
  return res;
}
