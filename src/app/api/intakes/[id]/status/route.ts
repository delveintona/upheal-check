import { NextResponse } from "next/server";
import { readJsonObject, staffOrResponse } from "@/lib/api";
import { parseWorkflowInput, updateWorkflow } from "@/lib/intakes";

// PATCH /api/intakes/:id/status  { status?, assignee_id?, is_detained? }
// 상태가 바뀌면 status_history는 DB 트리거가 기록한다.
export async function PATCH(request: Request, ctx: RouteContext<"/api/intakes/[id]/status">) {
  const auth = await staffOrResponse();
  if ("response" in auth) return auth.response;

  const body = await readJsonObject(request);
  if (!body) return NextResponse.json({ error: "JSON 객체가 필요합니다" }, { status: 400 });
  const { value, error } = parseWorkflowInput(body);
  if (error || !value) return NextResponse.json({ error }, { status: 422 });

  const { id } = await ctx.params;
  try {
    await updateWorkflow(id, value);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
