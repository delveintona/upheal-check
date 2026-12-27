import { NextResponse } from "next/server";
import { staffOrResponse } from "@/lib/api";
import { dropDriveListCache, listDrive } from "@/lib/intake-import";
import { importedDriveIds } from "@/lib/intakes";

// GET /api/import/pending — 드라이브에서 아직 인테이크로 가져오지 않은 사건(사건 폴더) 수 (상단 새로고침, ADR-021)
export async function GET(request: Request) {
  const auth = await staffOrResponse();
  if ("response" in auth) return auth.response;
  // ?fresh=1 — 위쪽 새로고침을 눌렀을 때: 기억해 둔 드라이브 목록을 버리고 다시 부른다
  if (new URL(request.url).searchParams.get("fresh") === "1") dropDriveListCache();

  try {
    const list = await listDrive();
    if (!list.configured) return NextResponse.json({ configured: false, pending: 0 });
    const imported = await importedDriveIds();
    // 사건 폴더 하나 = 한 건. 사건의 파일 하나라도 가져왔으면 그 사건은 가져온 것 (ADR-025)
    const cases = new Map<string, boolean>();
    for (const f of list.files) {
      const key = f.caseNo ?? `file:${f.id}`;
      cases.set(key, (cases.get(key) ?? false) || imported.has(f.id));
    }
    return NextResponse.json({ configured: true, pending: [...cases.values()].filter((done) => !done).length });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
