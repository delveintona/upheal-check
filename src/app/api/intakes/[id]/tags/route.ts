import { NextResponse } from "next/server";
import { readJsonObject, staffOrResponse } from "@/lib/api";
import { parseTagInput, updateTags } from "@/lib/intakes";

// PATCH /api/intakes/:id/tags  { country, reason, occurred_year?, documents? } — 정리 항목만. 원문은 바꾸지 않는다.
// occurred_year(발생 연도)·documents는 보내지 않으면 그대로 둔다. occurred_year는 null이면 비운다 (ADR-041).
export async function PATCH(request: Request, ctx: RouteContext<"/api/intakes/[id]/tags">) {
  const auth = await staffOrResponse();
  if ("response" in auth) return auth.response;

  const body = await readJsonObject(request);
  if (!body) return NextResponse.json({ error: "JSON 객체가 필요합니다" }, { status: 400 });
  const { value, error } = parseTagInput(body);
  if (error || !value) return NextResponse.json({ error }, { status: 422 });

  const { id } = await ctx.params;
  try {
    await updateTags(id, value, auth.user.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
