"use client";

import Link from "next/link";
import { usePanel } from "@/components/case-panel";

// 대시보드의 "배정받은 사건" — 누르면 접혀 있던 우측 패널이 펼쳐지고, 내가 맡은 종결 전 사건이 위쪽 사건 탭으로 열린다.
// 탭은 한 번에 `shown`건까지(패널의 탭 한도). 더 있으면 옆의 링크로 담당 사건 목록에 간다.
export function MyCasesButton({ ids, total }: { ids: string[]; total: number }) {
  const { openMany } = usePanel();
  if (total === 0) return <p className="flex h-9 items-center text-sm text-muted">배정받은 사건이 없습니다</p>;
  return (
    <div className="flex flex-wrap items-center gap-3">
      {total > ids.length && (
        <Link href="/mine" className="text-[13px] text-ink-soft underline underline-offset-2 hover:no-underline">
          {total}건 중 먼저 볼 {ids.length}건을 엽니다 · 전체 보기
        </Link>
      )}
      <button
        type="button"
        onClick={() => openMany(ids)}
        className="flex h-9 items-center gap-1.5 rounded-lg bg-ink px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-accent-dark"
      >
        배정받은 사건
        <span className="tabular-nums font-normal opacity-80">{total}건</span>
      </button>
    </div>
  );
}
