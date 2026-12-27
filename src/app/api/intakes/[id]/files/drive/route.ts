import { NextResponse, type NextRequest } from "next/server";
import { staffOrResponse } from "@/lib/api";
import { MAX_BYTES, recordDriveFile } from "@/lib/intake-files";
import { uploadCaseFile } from "@/lib/drive-upload";
import { DriveLinkError } from "@/lib/drive-user";
import { isUuid } from "@/lib/intakes";
import { createClient } from "@/lib/supabase/server";

// POST /api/intakes/:id/files/drive  (multipart: file=<파일 하나>) — 서류를 우리 단체의 구글 드라이브 사건 폴더에 올린다 (ADR-069)
// 사건의 접수번호는 로그인한 사람의 단체 사건만 읽힌다(RLS). 올린 뒤 이름·크기·드라이브 ID만 기록하고 파일은 이 앱에 두지 않는다.
export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const auth = await staffOrResponse();
  if ("response" in auth) return auth.response;
  const { id } = await ctx.params;
  if (!isUuid(id)) return NextResponse.json({ ok: false, message: "잘못된 사건 ID입니다." }, { status: 400 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string" || file.size === 0) return NextResponse.json({ ok: false, message: "올릴 파일을 고르세요." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ ok: false, message: "한 파일은 4MB까지 올릴 수 있습니다." }, { status: 400 });

  const supabase = await createClient();
  const { data: intake } = await supabase.from("intakes").select("case_no").eq("id", id).maybeSingle();
  if (!intake) return NextResponse.json({ ok: false, message: "사건을 찾을 수 없습니다." }, { status: 404 });

  try {
    const saved = await uploadCaseFile(auth.user, intake.case_no as string, file);
    const record = await recordDriveFile(id, auth.user.id, { id: saved.id, name: saved.name, size: file.size, mime: file.type || null });
    return NextResponse.json({ ok: true, where: saved.where, by: saved.by, file: record ?? { id: saved.id, name: saved.name, size: file.size, question_id: null, created_at: new Date().toISOString(), drive_id: saved.id } }, { status: 201 });
  } catch (e) {
    console.error("[드라이브 올리기]", (e as Error).message);
    return NextResponse.json({ ok: false, message: (e as Error).message, expired: e instanceof DriveLinkError && e.expired }, { status: 400 });
  }
}
