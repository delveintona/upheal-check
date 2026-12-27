"use client";

import { useState, useTransition } from "react";
import { saveDueDate } from "@/app/(staff)/case-actions";
import { READY_LABELS } from "@/lib/readiness";
import type { Deadline } from "@/lib/procedure";
import type { Sort, SortDir, SortKey } from "@/lib/case-sort";

// 사건 목록의 머리글(정렬)과 정리 현황 칸 (ADR-034·051).
// 넓은 목록은 표 머리글로, 좁은 목록(카드)은 목록 위 한 줄(CompactControls)로 같은 조작을 한다.

// 머리글 버튼 — 기존 머리글 글자(13px · 보조색)에 마우스를 올리면 바탕색 + 진한 글자
const HEAD_BTN =
  "inline-flex h-7 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-1.5 text-[13px] hover:bg-[#EBEEF2] hover:text-ink focus-visible:bg-[#EBEEF2] focus-visible:text-ink";

export const SORT_COLS: [SortKey, string][] = [
  ["case", "사건"],
  ["status", "상태"],
  ["due", "기한"],
];

// ▲ 오름차순 · ▼ 내림차순. 정렬하지 않은 칸도 자리를 비워 두어 글자가 밀리지 않게 한다.
function Arrow({ dir }: { dir: SortDir | null }) {
  return (
    <span aria-hidden className="inline-block w-2.5 text-center text-[9px] leading-none">
      {dir === "asc" ? "▲" : dir === "desc" ? "▼" : ""}
    </span>
  );
}

// 표 머리글 하나 — 누를 때마다 첫 방향 → 반대 방향 → 해제 (nextSort)
export function SortHeader({
  k,
  label,
  sort,
  onSort,
  end = false,
}: {
  k: SortKey;
  label: string;
  sort: Sort;
  onSort: (k: SortKey) => void;
  end?: boolean; // 접수처럼 오른쪽 정렬 칸 — 화살표를 글자 왼쪽에
}) {
  const dir = sort?.key === k ? sort.dir : null;
  return (
    <div
      role="columnheader"
      aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : "none"}
      className={`flex min-w-0 ${end ? "justify-end" : ""}`}
    >
      <button type="button" onClick={() => onSort(k)} className={`${HEAD_BTN} -mx-1.5 ${dir ? "font-medium text-ink" : "text-muted"}`}>
        {end && <Arrow dir={dir} />}
        {label}
        {!end && <Arrow dir={dir} />}
      </button>
    </div>
  );
}

// 좁은 목록(카드)에서 표 머리글 대신 쓰는 한 줄
export function CompactControls({ sort, onSort }: { sort: Sort; onSort: (k: SortKey) => void }) {
  return (
    <div role="group" aria-label="정렬" className="flex flex-wrap items-center gap-x-1 gap-y-1 px-6 py-1.5 @[780px]:hidden">
      <span className="mr-0.5 text-[13px] text-muted">정렬</span>
      {SORT_COLS.map(([k, label]) => {
        const dir = sort?.key === k ? sort.dir : null;
        return (
          <button key={k} type="button" onClick={() => onSort(k)} aria-pressed={!!dir} className={`${HEAD_BTN} ${dir ? "font-medium text-ink" : "text-muted"}`}>
            {label}
            <Arrow dir={dir} />
            {dir && <span className="sr-only">{dir === "asc" ? "오름차순" : "내림차순"}</span>}
          </button>
        );
      })}
    </div>
  );
}

// 정리 현황 칸 — 채워야 할 정리 항목(국가·사유·절차 단계·통지일·서류) 중 몇 개가 찬지를 짧은 막대와 숫자로, 빠진 것은 이름으로 (ADR-051).
// 빠진 이름을 누르면 그 사건 상세정보의 정리 항목 칸이 열린다(onPick). 낱말을 찾는 것이 아니라 칸이 비었는지만 본다.
export function ReadyCell({ ready, onPick, className = "" }: { ready: boolean[]; onPick: () => void; className?: string }) {
  const have = ready.filter(Boolean).length;
  const total = ready.length;
  const done = READY_LABELS.filter((_, i) => ready[i]);
  const missing = READY_LABELS.filter((_, i) => !ready[i]);
  // 막대 없이 글자만 — 위 줄은 입력된 항목, 아래 줄은 빠진 항목(주황). 숫자는 입력된 수 / 전체 수다.
  return (
    <div role="cell" className={`min-w-0 ${className}`} title={`정리 항목 ${total}개 중 ${have}개 입력`}>
      <p className="truncate text-[13px] leading-5">
        <span className="font-semibold tabular-nums">
          {have}/{total}
        </span>{" "}
        {missing.length === 0 ? (
          <span className="font-medium text-ok">모두 정리됨</span>
        ) : have > 0 ? (
          <span className="text-muted">입력됨 · {done.join(" · ")}</span>
        ) : (
          <span className="text-muted">입력된 항목 없음</span>
        )}
      </p>
      {missing.length > 0 && (
        <p className="mt-0.5 truncate text-[13px] leading-5">
          <button
            type="button"
            onClick={onPick}
            aria-label={`빠진 정보 ${missing.join(", ")}, 정리 항목으로 열기`}
            className="cursor-pointer rounded-sm text-left font-medium text-warn hover:underline"
          >
            ＋ {missing.join(" · ")}
          </button>
        </p>
      )}
    </div>
  );
}

// 기한 칸 — 접수 N일 전 대신 "언제까지"를 보인다 (ADR-060). 기한이 없으면 날짜를 바로 넣을 수 있다.
//   통지일: 최초 난민신청 결과를 받은 날 → 이의신청 기한(30일 뒤)이 계산된다. 체류 만료: 체류 기간이 끝나는 날.
const monthDay = (iso: string) => `${+iso.slice(5, 7)}월 ${+iso.slice(8, 10)}일`;

export function DueCell({ id, deadline, title }: { id: string; deadline: Deadline | null; title?: string }) {
  const [editing, setEditing] = useState(false);
  const [kind, setKind] = useState<"notice" | "residence">("notice");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = (day: string) => {
    if (day === "") return;
    setMsg(null);
    start(async () => {
      const r = await saveDueDate(id, kind, day);
      if (!r.ok) setMsg(r.message ?? "저장하지 못했습니다.");
      else setEditing(false);
    });
  };

  if (deadline && !editing) {
    const tone = deadline.left < 0 ? "bg-danger-soft text-danger" : deadline.left <= 14 ? "bg-warn-soft text-warn" : "bg-line-soft text-ink-soft";
    return (
      <div role="cell" className="min-w-0 text-right" title={title}>
        <span className={`inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${tone}`}>
          {deadline.left < 0 ? `${-deadline.left}일 지남` : deadline.left === 0 ? "오늘까지" : `D-${deadline.left}`}
        </span>
        <p className="mt-0.5 whitespace-nowrap text-[13px] tabular-nums text-ink">{monthDay(deadline.dueOn)}까지</p>
        <p className="whitespace-nowrap text-xs text-muted">
          {deadline.kind}{" "}
          <button type="button" onClick={() => setEditing(true)} className="cursor-pointer underline underline-offset-2 hover:text-ink">
            고치기
          </button>
        </p>
      </div>
    );
  }

  return (
    <div role="cell" className="min-w-0 text-right" title={title}>
      {!deadline && <p className="mb-1 text-xs text-muted">기한 없음 · 날짜를 넣으세요</p>}
      <div className="flex flex-col items-end gap-1">
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as "notice" | "residence")}
          aria-label="어떤 날짜인지"
          className="h-7 w-[8.4rem] rounded-md border border-line-strong bg-white px-1 text-xs text-ink"
        >
          <option value="notice">통지일</option>
          <option value="residence">체류 만료</option>
        </select>
        <input
          type="date"
          aria-label={kind === "notice" ? "최초 결과 통지일 — 넣으면 이의신청 기한(30일 뒤)이 계산됩니다" : "체류 만료일"}
          title={kind === "notice" ? "최초 결과 통지일 — 넣으면 이의신청 기한(30일 뒤)이 계산됩니다" : "체류 만료일"}
          disabled={pending}
          onChange={(e) => save(e.target.value)}
          className="h-7 w-[8.4rem] rounded-md border border-line-strong bg-white px-1.5 text-xs text-ink disabled:opacity-60"
        />
        {editing && (
          <button type="button" onClick={() => setEditing(false)} className="text-xs text-muted underline underline-offset-2 hover:text-ink">
            취소
          </button>
        )}
      </div>
      {pending && <p className="mt-0.5 text-xs text-muted">저장 중…</p>}
      {msg && (
        <p role="alert" className="mt-0.5 text-xs text-danger">
          {msg}
        </p>
      )}
    </div>
  );
}
