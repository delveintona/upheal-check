import { NextResponse, type NextRequest } from "next/server";
import { staffOrResponse } from "@/lib/api";
import { listCaseFiles, uploadCaseFiles } from "@/lib/intake-files";
import { isUuid } from "@/lib/intakes";

// GET  /api/intakes/:id/files  → 올려 둔 문서 목록
// POST /api/intakes/:id/files  (multipart: files=<파일들>, question_id=Qnn 선택) → 문서 올리기 (ADR-066)
// 원문(raw_text)은 건드리지 않는다. 지우기·고치기는 없다.
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const auth = await staffOrResponse();
  if ("response" in auth) return auth.response;
  const { id } = await ctx.params;
  if (!isUuid(id)) return NextResponse.json({ error: "잘못된 사건 ID입니다" }, { status: 400 });
  try {
    return NextResponse.json(await listCaseFiles(id));
  } catch (e) {
    console.error("[파일 목록]", e);
    return NextResponse.json({ error: "파일 목록을 불러오지 못했습니다" }, { status: 500 });
  }
}

export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const auth = await staffOrResponse();
  if ("response" in auth) return auth.response;
  const { id } = await ctx.params;
  if (!isUuid(id)) return NextResponse.json({ error: "잘못된 사건 ID입니다" }, { status: 400 });
  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "파일을 읽지 못했습니다" }, { status: 400 });
  const files = form.getAll("files").filter((f): f is File => typeof f !== "string" && f.size > 0);
  const qRaw = form.get("question_id");
  const questionId = typeof qRaw === "string" && qRaw !== "" ? qRaw : null;
  const r = await uploadCaseFiles(id, auth.user.orgId, auth.user.id, files, questionId);
  return NextResponse.json(r, { status: r.ok ? 201 : 400 });
}
