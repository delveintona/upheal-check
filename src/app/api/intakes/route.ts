import { NextResponse, type NextRequest } from "next/server";
import { staffOrResponse } from "@/lib/api";
import { createIntakes, listIntakes, normalizeIntakes, parseFilters } from "@/lib/intakes";

// GET /api/intakes?country=A국&country=B국&reason=war,political&status=&from=&to=&detained=1
export async function GET(request: NextRequest) {
  const auth = await staffOrResponse();
  if ("response" in auth) return auth.response;

  const intakes = await listIntakes(parseFilters(request.nextUrl.searchParams));
  // 목록 응답에는 원문을 싣지 않는다. 원문은 상세 조회로만.
  return NextResponse.json({
    intakes: intakes.map((i) => {
      const rest = { ...i };
      delete rest.raw_text;
      return rest;
    }),
  });
}

// POST /api/intakes — 통합 업로드. 단건 객체, 배열, { intakes: [...] } 모두 허용.
export async function POST(request: NextRequest) {
  const auth = await staffOrResponse();
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON 본문이 필요합니다" }, { status: 400 });
  }

  const { items, errors } = normalizeIntakes(body);
  if (errors.length > 0) return NextResponse.json({ errors }, { status: 422 });
  if (items.length === 0) return NextResponse.json({ error: "저장할 항목이 없습니다" }, { status: 400 });

  try {
    const created = await createIntakes(items);
    return NextResponse.json({ created }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}

// 원문 수정·삭제 API는 만들지 않는다 (CLAUDE.md 절대 원칙).
