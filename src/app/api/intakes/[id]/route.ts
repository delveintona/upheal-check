import { NextResponse } from "next/server";
import { staffOrResponse } from "@/lib/api";
import { getIntake, getStatusHistory } from "@/lib/intakes";

// GET /api/intakes/:id
export async function GET(_request: Request, ctx: RouteContext<"/api/intakes/[id]">) {
  const auth = await staffOrResponse();
  if ("response" in auth) return auth.response;

  const { id } = await ctx.params;
  const intake = await getIntake(id);
  if (!intake) return NextResponse.json({ error: "찾을 수 없습니다" }, { status: 404 });
  const history = await getStatusHistory(id);
  return NextResponse.json({ intake, history });
}
