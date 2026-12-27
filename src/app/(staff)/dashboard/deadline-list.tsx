"use client";

import { usePanel } from "@/components/case-panel";

// 대시보드 "먼저 볼 사건" — 기한이 가까운 사건을 한 줄씩. 누르면 우측 패널이 펼쳐지고 그 사건이 탭으로 열린다 (ADR-051).
export type DeadlineItem = {
  id: string;
  caseNo: string;
  kind: string; // 이의신청 · 체류 만료
  dueOn: string;
  left: number; // 남은 날수, 음수면 지난 날수
  assignee: string | null;
  detained: boolean;
};

export function DeadlineList({ items }: { items: DeadlineItem[] }) {
  const { open } = usePanel();
  return (
    <ul className="-mx-2">
      {items.map((it) => {
        const tone = it.left < 0 ? "bg-danger-soft text-danger" : it.left <= 7 ? "bg-warn-soft text-warn" : "bg-line-soft text-ink-soft";
        return (
          <li key={it.id}>
            <button
              type="button"
              onClick={() => open(it.id)}
              className="grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 rounded-lg px-2 py-2.5 text-left hover:bg-canvas"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate text-[15px] font-semibold">{it.caseNo}</span>
                {it.detained && <span className="shrink-0 rounded-md bg-danger-soft px-1.5 py-px text-xs font-medium text-danger">구금</span>}
              </span>
              <span className={`row-span-2 self-center justify-self-end whitespace-nowrap rounded-md px-2 py-1 text-[13px] font-semibold tabular-nums ${tone}`}>
                {it.left < 0 ? `${-it.left}일 지남` : it.left === 0 ? "오늘까지" : `D-${it.left}`}
              </span>
              <span className="min-w-0 truncate text-[13px] text-muted">
                {it.kind} 기한 {it.dueOn} · {it.assignee ?? "미배정"}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
