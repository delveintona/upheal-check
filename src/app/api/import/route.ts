import { NextResponse, type NextRequest } from "next/server";
import { staffOrResponse } from "@/lib/api";
import { classify, type Classification } from "@/lib/classify";
import { readDriveFiles, readUploads, type ReadResult } from "@/lib/intake-import";
import { listCountries, type Attachment } from "@/lib/intakes";

// POST /api/import — 파일을 읽어 원문 후보와 분류 제안을 돌려준다. 저장은 하지 않는다.
//   multipart: files=<파일 여러 개>                         → 파일 하나(CSV는 한 줄)가 한 건
//   JSON: { cases: [{ caseNo, files: [{ id, name }] }] }    → 드라이브 사건 폴더 하나가 한 건 (ADR-025)
//   JSON: { driveIds: ["…"], names?: { id: 이름 } }         → 드라이브 파일 하나가 한 건 (사건 폴더 구조가 없을 때)
//                                                             names가 있으면 글을 못 꺼낸 파일도 빈 건으로 (ADR-032 글자 인식)
// 글자 꺼내기는 Supabase Edge Function이, 분류 제안은 여기서 한다.
// 저장은 실무자가 확인한 뒤 POST /api/intakes 로 한다. (ADR-019·020·021)

export type ImportDraft = {
  source: string; // 사건 번호, 파일 이름 (CSV는 "이름 N행")
  caseNo: string | null; // 드라이브 사건 폴더 이름 = 접수번호 기본값
  raw_text: string;
  form_row?: { h: string; v: string }[]; // 응답 시트 한 줄(열 순서 그대로) — 한 건이 파일 하나(CSV 한 줄)일 때만 (ADR-063)
  suggestion: Classification;
  // 저장할 때 raw_attachments에 남긴다 — 읽지 못한 파일도 포함해 "이미 가져온 드라이브 파일"을 가린다
  attachments: Attachment[];
  unreadable: string[]; // 글자를 꺼내지 못한 파일 이름 (사건 단위)
};
export type ImportResult = { drafts: ImportDraft[]; errors: ReadResult["errors"] };

type DriveCase = { caseNo: string; files: { id: string; name: string }[] };

const ID = /^[\w-]+$/;

export async function POST(request: NextRequest) {
  const auth = await staffOrResponse();
  if ("response" in auth) return auth.response;

  const countries = await listCountries();
  const result: ImportResult = { drafts: [], errors: [] };
  const draft = (d: Omit<ImportDraft, "suggestion">): ImportDraft => ({ ...d, suggestion: classify(d.raw_text, countries) });

  try {
    if (request.headers.get("content-type")?.includes("multipart/form-data")) {
      const incoming = await request.formData();
      const form = new FormData();
      for (const f of incoming.getAll("files")) if (typeof f !== "string") form.append("files", f, f.name);
      if (!form.has("files")) return NextResponse.json({ error: "읽을 파일이 없습니다" }, { status: 400 });
      const r = await readUploads(form);
      for (const t of r.texts) {
        result.drafts.push(
          draft({ source: t.source, caseNo: null, raw_text: t.text, form_row: t.row, attachments: [{ source: "upload", name: fileOf(t.source) }], unreadable: [] }),
        );
      }
      result.errors.push(...r.errors);
      return NextResponse.json(result);
    }

    const body = (await request.json().catch(() => null)) as { cases?: unknown; driveIds?: unknown; names?: unknown } | null;
    const cases = parseCases(body?.cases);
    if (cases.length > 0) {
      // 사건마다 파일을 모두 읽어, 읽힌 글을 파일 이름 머리줄과 함께 하나의 원문으로 잇는다. 글 자체는 고치지 않는다.
      const read = await Promise.all(
        cases.map(async (c) => ({
          c,
          files: await Promise.all(c.files.map(async (f) => ({ f, r: await readDriveFiles([f.id]) }))),
        })),
      );
      for (const { c, files } of read) {
        const texts = files.flatMap(({ f, r }) => r.texts.map((t) => ({ name: f.name, label: t.source, text: t.text })));
        const unreadable = files.filter(({ r }) => r.texts.length === 0).map(({ f }) => f.name);
        for (const { f, r } of files) for (const e of r.errors) result.errors.push({ source: `${c.caseNo} · ${f.name}`, error: e.error });
        const raw_text = texts
          .map((t, i) => `[${i + 1}/${texts.length} ${t.label}]\n${t.text}`)
          .join("\n\n");
        result.drafts.push(
          draft({
            source: c.caseNo,
            caseNo: c.caseNo,
            raw_text,
            form_row: texts.length === 1 ? files.flatMap(({ r }) => r.texts).find((t) => t.row)?.row : undefined,
            attachments: c.files.map((f) => ({ source: "drive" as const, name: f.name, drive_id: f.id })),
            unreadable,
          }),
        );
      }
      return NextResponse.json(result);
    }

    const ids = Array.isArray(body?.driveIds) ? body.driveIds.filter((v): v is string => typeof v === "string" && ID.test(v)) : [];
    if (ids.length === 0) return NextResponse.json({ error: "읽을 파일이 없습니다" }, { status: 400 });
    const names = parseNames(body?.names);
    const results = await Promise.all(ids.map((id) => readDriveFiles([id]).then((r) => ({ id, r }))));
    for (const { id, r } of results) {
      if (r.texts.length === 0 && names.has(id)) {
        // 글을 못 꺼낸 파일도 빈 건으로 돌려준다 — 스캔본·사진은 화면에서 글자 인식으로 읽을 수 있다 (ADR-032)
        const name = names.get(id)!;
        result.drafts.push(
          draft({ source: name, caseNo: null, raw_text: "", attachments: [{ source: "drive", name, drive_id: id }], unreadable: [name] }),
        );
      }
      for (const t of r.texts) {
        result.drafts.push(
          draft({
            source: t.source,
            caseNo: null,
            raw_text: t.text,
            form_row: t.row,
            attachments: [{ source: "drive", name: fileOf(t.source), drive_id: id }],
            unreadable: [],
          }),
        );
      }
      result.errors.push(...r.errors);
    }
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}

function parseCases(v: unknown): DriveCase[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((c) => {
    const { caseNo, files } = (c ?? {}) as { caseNo?: unknown; files?: unknown };
    if (typeof caseNo !== "string" || !caseNo.trim() || !Array.isArray(files)) return [];
    const ok = files.filter(
      (f): f is { id: string; name: string } => !!f && typeof f.id === "string" && ID.test(f.id) && typeof f.name === "string",
    );
    return ok.length ? [{ caseNo: caseNo.trim(), files: ok.map((f) => ({ id: f.id, name: f.name.slice(0, 200) })) }] : [];
  });
}

// { "<드라이브 ID>": "파일 이름" } — 글을 못 꺼낸 파일의 이름을 화면에 보이려고 받는다
function parseNames(v: unknown): Map<string, string> {
  const out = new Map<string, string>();
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const [id, name] of Object.entries(v)) if (ID.test(id) && typeof name === "string" && name.trim()) out.set(id, name.slice(0, 200));
  return out;
}

// "응답.csv 2행" → "응답.csv"
function fileOf(label: string) {
  return label.replace(/ \d+행$/, "");
}
