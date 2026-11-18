import type { Attachment } from "@/lib/intakes";

// 인테이크와 함께 받은 파일 기록(raw_attachments)을 화면용으로 고른다 (ADR-037).
// 파일 내용은 없고 이름·어디서 왔는지·드라이브 ID만 있다. 모양이 다른 값은 버린다.
// 서버(사건 화면·loadCaseDetail)와 브라우저 모두에서 쓰므로 "use client"를 붙이지 않는다.
export function attachmentsOf(raw: unknown): Attachment[] {
  if (!Array.isArray(raw)) return [];
  const out: Attachment[] = [];
  for (const a of raw) {
    if (!a || typeof a !== "object") continue;
    const { source, name, drive_id } = a as Record<string, unknown>;
    if ((source !== "drive" && source !== "upload") || typeof name !== "string" || !name.trim()) continue;
    out.push({ source, name, ...(typeof drive_id === "string" && /^[\w-]+$/.test(drive_id) ? { drive_id } : {}) });
  }
  return out;
}
