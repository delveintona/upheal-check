"use client";

import { Fragment } from "react";
import { ITEM_LABELS } from "@/lib/classify";
import { reqSplit, reqText, type ReqView, type Sort, type SortDir, type SortKey } from "@/lib/case-sort";

// 사건 목록의 머리글(정렬 · 충족/불충족 요건 표시)과 요건 칸 (ADR-034).
// 넓은 목록은 표 머리글로, 좁은 목록(카드)은 목록 위 한 줄(CompactControls)로 같은 조작을 한다.

// 머리글 버튼 — 기존 머리글 글자(13px · 보조색)에 마우스를 올리면 바탕색 + 진한 글자
const HEAD_BTN =
  "inline-flex h-7 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-1.5 text-[13px] hover:bg-[#EBEEF2] hover:text-ink focus-visible:bg-[#EBEEF2] focus-visible:text-ink";

export const SORT_COLS: [SortKey, string][] = [
  ["case", "사건"],
  ["status", "상태"],
  ["received", "접수"],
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

const REQ_ARIA: Record<ReqView, string> = {
  off: "요건 표시: 전체, 누르면 불충족 요건만 표시",
  missing: "요건 표시: 불충족 요건, 누르면 충족 요건만 표시",
  found: "요건 표시: 충족 요건, 누르면 전체 표시",
};

// "충족 요건 / 불충족 요건" — 정렬이 아니라 칸에 보일 요건을 고른다. 꺼짐 → 불충족 → 충족 → 꺼짐
export function ReqViewButton({ view, onNext, className = "" }: { view: ReqView; onNext: () => void; className?: string }) {
  const part = (on: boolean) => (on ? "font-semibold text-ink" : "font-normal text-muted");
  return (
    <button type="button" onClick={onNext} aria-label={REQ_ARIA[view]} className={`${HEAD_BTN} ${className}`}>
      <span className={part(view === "found")}>충족 요건</span>
      <span aria-hidden className="text-muted">
        /
      </span>
      <span className={part(view === "missing")}>불충족 요건</span>
    </button>
  );
}

// 좁은 목록(카드)에서 표 머리글 대신 쓰는 한 줄
export function CompactControls({
  sort,
  onSort,
  view,
  onView,
}: {
  sort: Sort;
  onSort: (k: SortKey) => void;
  view: ReqView;
  onView: () => void;
}) {
  return (
    <div role="group" aria-label="정렬과 요건 표시" className="flex flex-wrap items-center gap-x-1 gap-y-1 px-6 py-1.5 @[720px]:hidden">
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
      <span aria-hidden className="mx-1 h-4 w-px bg-line" />
      <ReqViewButton view={view} onNext={onView} />
    </div>
  );
}

// 배지 색은 표시 상태와 상관없이 찾은 칸 수로 — 6칸 초록 · 4~5칸 노랑 · 3칸 이하 빨강 (ADR-027)
function badgeTone(have: number, total: number) {
  return have === total ? "bg-[#E3F1E7] text-[#1F6B3A]" : have >= 4 ? "bg-brand-soft text-brand-ink" : "bg-[#FDE3E3] text-[#B3262A]";
}

// 요건 칸 — 6칸 박스는 늘 그대로, 배지·문구만 표시 상태(꺼짐 · 불충족 · 충족)에 따라 바뀐다.
// 요건 이름은 작은 버튼: 누르면 그 사건 상세정보의 보완 요청 칸이 그 항목으로 열린다(onPick).
// 넓은 목록에서는 한 줄 말줄임 + 마우스 툴팁, 키보드로 이름에 가면 줄이 펼쳐져 전부 보인다. 카드에서는 줄바꿈.
export function ReqCell({
  cells,
  view,
  onPick,
  className = "",
}: {
  cells: boolean[];
  view: ReqView;
  onPick: (i: number) => void;
  className?: string;
}) {
  const { found, missing } = reqSplit(cells);
  const total = cells.length;
  const names = (idx: number[]) =>
    idx.map((i, n) => (
      <Fragment key={i}>
        {n > 0 && "·"}
        <button
          type="button"
          onClick={() => onPick(i)}
          aria-label={`${ITEM_LABELS[i]}, 보완 요청으로 열기`}
          className="cursor-pointer rounded-sm underline decoration-dotted underline-offset-2 hover:bg-[#EBEEF2] hover:decoration-solid"
        >
          {ITEM_LABELS[i]}
        </button>
      </Fragment>
    ));

  return (
    <div role="cell" className={`min-w-0 ${className}`}>
      <div className="flex items-center gap-2">
        <span className="flex gap-[3px]" aria-hidden>
          {cells.map((on, i) => (
            <span
              key={i}
              className={`h-3 w-3.5 rounded-[3px] ${on ? "bg-brand ring-1 ring-inset ring-[#E2B53C]" : "bg-[#FDECEC] ring-1 ring-inset ring-[#E7A3A3]"}`}
            />
          ))}
        </span>
        <span className={`whitespace-nowrap rounded-md px-1.5 py-px text-xs font-semibold tabular-nums ${badgeTone(found.length, total)}`}>
          {view === "missing" ? (
            <>
              <span className="sr-only">불충족 요건 </span>
              {missing.length}/{total}
            </>
          ) : view === "found" ? (
            <>
              <span className="sr-only">충족 요건 </span>
              {found.length}/{total}
            </>
          ) : (
            `충족 ${found.length} / 불충족 ${missing.length}`
          )}
        </span>
      </div>
      <p
        title={reqText(cells, view)}
        className="mt-1 text-xs leading-5 @[720px]:truncate @[720px]:has-[:focus-visible]:overflow-visible @[720px]:has-[:focus-visible]:whitespace-normal"
      >
        {view === "missing" ? (
          missing.length ? (
            <span className="text-[#B3262A]">원문에서 못 찾음: {names(missing)}</span>
          ) : (
            <span className="text-[#1F6B3A]">모든 요건 충족</span>
          )
        ) : view === "found" ? (
          <span className="text-muted">{found.length ? <>원문에서 찾음: {names(found)}</> : "충족 요건 없음"}</span>
        ) : (
          <>
            <span className="text-muted">찾음: {found.length ? names(found) : "없음"}</span>
            <span className="text-muted"> / </span>
            <span className="text-[#B3262A]">못 찾음: {missing.length ? names(missing) : "없음"}</span>
          </>
        )}
      </p>
    </div>
  );
}
