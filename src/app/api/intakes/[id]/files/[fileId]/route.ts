import { NextResponse, type NextRequest } from "next/server";
import { staffOrResponse } from "@/lib/api";
import { fileLink } from "@/lib/intake-files";

// GET /api/intakes/:id/files/:fileId → 60초짜리 주소로 보낸다 (같은 단체 사람만, 공개 링크는 만들지 않는다)
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string; fileId: string }> }) {
  const auth = await staffOrResponse();
  if ("response" in auth) return auth.response;
  const { id, fileId } = await ctx.params;
  const url = await fileLink(id, fileId);
  if (!url) return NextResponse.json({ error: "파일을 찾을 수 없습니다" }, { status: 404 });
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
