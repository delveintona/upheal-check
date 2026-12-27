"use server";

import { refresh } from "next/cache";
import { requireStaff } from "@/lib/dal";
import { createIntakes, type Attachment } from "@/lib/intakes";
import { uploadCaseFile } from "@/lib/drive-upload";
import { todayInSeoul } from "@/lib/labels";
import { QUESTIONS } from "@/lib/intake-schema";
import { failMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

// 사이트에서 직접 작성한 응답으로 새 사건을 만든다 (ADR-066). 구글폼 응답과 같은 모양으로 저장한다:
//   form_row = 문항 순서 그대로 [{h: 문항 제목, v: 값}] (빈 칸 포함), raw_text = "문항: 값" 줄(답한 것만).
// 파일 문항은 여기서 받지 않는다 — 사건을 만든 뒤 파일 올리기 길로 올린다. 가상·비식별 데이터만.
export type WriteState = { ok: true; id: string; case_no: string; drive: string | null } | { ok: false; message: string };
// drive: 접수한 사건을 드라이브에도 올린 위치(예: 01_접수/2026-1203-001/인테이크 원본). 드라이브에 올리지 못했으면 null (사건은 사이트에 저장됨)

const MAX_VALUE = 20_000;

async function nextCaseNo(): Promise<string> {
  const day = todayInSeoul().replace(/-/g, ""); // YYYYMMDD
  const prefix = `${day.slice(0, 4)}-${day.slice(4)}-`;
  const supabase = await createClient();
  const { data } = await supabase.from("intakes").select("case_no").like("case_no", `${prefix}%`);
  const max = (data ?? []).reduce((m, r) => Math.max(m, Number((r.case_no as string).slice(prefix.length)) || 0), 0);
  return `${prefix}${String(max + 1).padStart(3, "0")}`;
}

export async function createWrittenIntake(answers: Record<string, string>): Promise<WriteState> {
  const user = await requireStaff();
  const known = new Map(QUESTIONS.filter((q) => q.type !== "file").map((q) => [q.id, q]));
  const clean = new Map<string, string>();
  for (const [id, v] of Object.entries(answers ?? {})) {
    if (!known.has(id) || typeof v !== "string") continue;
    const t = v.replace(/\r\n/g, "\n").trim();
    if (t === "") continue;
    if (t.length > MAX_VALUE) return { ok: false, message: `${known.get(id)!.title} 답변이 너무 깁니다.` };
    clean.set(id, t);
  }
  if (clean.size === 0) return { ok: false, message: "하나 이상 입력하세요." };

  const form_row = QUESTIONS.filter((q) => q.type !== "file").map((q) => ({ h: q.title, v: clean.get(q.id) ?? "" }));
  const raw_text = QUESTIONS.filter((q) => clean.has(q.id))
    .map((q) => `${q.title}: ${clean.get(q.id)}`)
    .join("\n");

  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const case_no = await nextCaseNo();
      // 접수한 사건 자체를 드라이브 '인테이크 원본'에 응답 글 파일로 먼저 올린다 — 드라이브 사건 폴더와 같은 모양이 된다.
      // 올린 파일의 ID를 원문 첨부 기록(raw_attachments)에 남겨야 확인 대기가 이 사건을 새 건으로 다시 잡지 않는다.
      let drive: string | null = null;
      let raw_attachments: Attachment[] = [];
      try {
        const file = new File([raw_text], `${case_no} 인테이크 응답.txt`, { type: "text/plain" });
        const saved = await uploadCaseFile(user, case_no, file, "intake");
        raw_attachments = [{ source: "drive", name: saved.name, drive_id: saved.id }];
        drive = saved.where;
      } catch (e) {
        console.error("[접수 사건 드라이브 올리기]", (e as Error).message); // 드라이브가 연결되지 않았거나 권한이 없으면 사이트에만 저장한다
      }
      try {
        const [row] = await createIntakes([
          {
            case_no,
            received_at: todayInSeoul(),
            source: "form",
            language: null,
            raw_text,
            form_row,
            is_detained: false,
            country: clean.get("Q02") ?? null,
            reason: null,
            raw_attachments,
          },
        ]);
        refresh();
        return { ok: true, id: row.id as string, case_no: row.case_no as string, drive };
      } catch (e) {
        if (!/duplicate|unique|23505/i.test((e as Error).message)) throw e; // 같은 번호가 동시에 생겼으면 다시 센다
      }
    }
    return { ok: false, message: "사건 번호를 만들지 못했습니다. 다시 시도하세요." };
  } catch (e) {
    return { ok: false, message: failMessage("사건을 만들지", e) };
  }
}
