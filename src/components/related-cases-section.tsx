"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { CaseRow } from "@/lib/case-rows";
import { RelatedCases, type RelMode } from "./case-panel";

// 사건 상세 화면의 사건 비교 — 사건 패널과 같은 조건 칩(같은 국가·같은 사유·같은 언어·같은 서류)을 쓴다 (ADR-029·038).
// 처음엔 같은 국가 + 같은 사유, 사건을 누르면 그 사건 상세로 간다.
export function RelatedCasesSection({ row, rows }: { row: CaseRow; rows: CaseRow[] }) {
  const router = useRouter();
  const [relBy, setRelBy] = useState<RelMode[]>(["country", "reason"]); // 처음엔 같은 국가 + 같은 사유 (ADR-038)
  return (
    <section className="rounded-xl border border-line bg-white p-4">
      <RelatedCases row={row} rows={rows} relBy={relBy} setRelBy={setRelBy} open={(id) => router.push(`/intakes/${id}`)} views={false} />
    </section>
  );
}
