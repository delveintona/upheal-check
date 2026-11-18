"use client";

import { useEffect, useMemo, useState } from "react";
import { ITEM_LABELS } from "@/lib/classify";
import { CELL_ITEMS } from "@/lib/detail-focus";
import { MISSING, REASON_LABEL, STATUS_LABEL } from "@/lib/labels";
import { REASONS } from "@/lib/types";
import { nextReqView, nextSort, parseReqView, parseSort, sortNote, sortParam, sortRows, type ReqView, type Sort, type SortKey } from "@/lib/case-sort";
import type { CaseRow } from "@/lib/case-rows";
import { AssignButton, PILL, onRowClick, usePanel } from "./case-panel";
import { CompactControls, ReqCell, ReqViewButton, SortHeader } from "./case-board-columns";

// 사건 목록 — 시안 1~3 (ADR-021·022). 배정된 사건·접수 사건·과거 사건·찾기 결과가 같이 쓴다.
// 사건 줄 어디를 눌러도 공통 가운데 패널(case-panel.tsx)에 탭으로 열린다 — 원본·관련 사건·상세정보는 패널 안에서 고른다 (ADR-027).
// 사건·상태·접수 머리글 정렬과 충족/불충족 요건 표시는 서로 따로 켜진다. 탭·찾기·조건을 바꿔도 남는다 (ADR-034).
// 목록 칸이 좁으면(720px 미만) 표 대신 사건마다 카드 — 화면 폭이 아니라 옆 패널에 따라 목록 폭이 바뀌어서 컨테이너 쿼리로 (ADR-034).

export type Scope = "mine" | "open" | "closed" | "all";
export type BoardInitial = {
  tab?: string;
  country?: string;
  reason?: string;
  assignee?: string;
  q?: string;
  detained?: boolean;
  order?: string; // 머리글 정렬 (예: received-asc)
  show?: string; // 요건 표시 (missing · found)
};

const TINTS = ["bg-brand-soft text-brand-ink", "bg-[#E4E9F0] text-ink", "bg-[#FDE7DC] text-[#A3461A]", "bg-[#FDE3E3] text-[#B3262A]"];
function tintOf(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TINTS[h % TINTS.length];
}

// 넓을 때의 표 칸 — 모든 칸이 fr 비율로 함께 늘고 준다. 가운데 패널을 숨겨 목록이 넓어져도 첫 칸만 늘고 나머지가 오른쪽에 붙어 있지 않게 (ADR-034).
// 최솟값 합 + 칸 사이·좌우 여백이 720px 안에 들어가게 맞췄다.
const GRID: Record<Scope, string> = {
  mine: "@[720px]:grid-cols-[minmax(160px,2.2fr)_minmax(200px,2fr)_minmax(96px,0.9fr)_minmax(80px,0.7fr)]",
  open: "@[720px]:grid-cols-[minmax(140px,2.2fr)_minmax(184px,2fr)_minmax(104px,1fr)_minmax(92px,0.9fr)_minmax(72px,0.7fr)]",
  all: "@[720px]:grid-cols-[minmax(140px,2.2fr)_minmax(184px,2fr)_minmax(104px,1fr)_minmax(92px,0.9fr)_minmax(72px,0.7fr)]",
  closed: "@[720px]:grid-cols-[minmax(160px,2.4fr)_minmax(92px,1fr)_minmax(92px,1fr)_minmax(72px,0.8fr)_minmax(104px,1.2fr)]",
};
// 좁을 때의 카드 칸 — 사건 | 상태, 요건(두 칸), 담당자 | 접수. 과거 사건은 사건, 접수일 · 종결일 · 걸린 기간, 담당자.
const CARD: Record<Scope, string> = {
  mine: "grid-cols-[minmax(0,1fr)_auto]",
  open: "grid-cols-[minmax(0,1fr)_auto]",
  all: "grid-cols-[minmax(0,1fr)_auto]",
  closed: "grid-cols-3",
};
// 카드에서만 보이는 칸 이름
const CARD_LABEL = "block text-xs text-muted @[720px]:hidden";

const btn = "h-[30px] whitespace-nowrap rounded-lg border border-[#CBD2DC] bg-white px-2.5 text-[13px] text-ink hover:bg-canvas";
const field = "h-8 rounded-lg border border-[#CBD2DC] bg-white px-2 text-[13px] text-ink";

function daysBetween(from: string, to: string) {
  const d = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  return Math.round((d(to) - d(from)) / 86400000);
}

export function CaseBoard({
  scope,
  rows,
  me,
  today,
  initial = {},
  heading,
}: {
  scope: Scope;
  rows: CaseRow[];
  me: { id: string; name: string };
  today: string;
  initial?: BoardInitial;
  heading: string;
}) {
  const { open, register, activeId, assign, assignMany, assigning, assignError } = usePanel();
  const [picked, setPicked] = useState<string[]>([]); // 여러 건 배정용으로 고른 미배정 사건
  // 사건 기록 DB에는 탭이 "전체"뿐이다 — 예전 주소(?tab=mine)로 들어와도 전체로
  const [tab, setTab] = useState(scope === "closed" ? "all" : (initial.tab ?? "all"));
  const [q, setQ] = useState(initial.q ?? "");
  const [country, setCountry] = useState(initial.country ?? "");
  const [reason, setReason] = useState(initial.reason ?? "");
  const [assignee, setAssignee] = useState(initial.assignee ?? "");
  const [detainedOnly, setDetainedOnly] = useState(!!initial.detained);
  // 머리글 정렬(한 번에 한 칸)과 요건 표시 — 과거 사건은 칸이 달라 쓰지 않는다
  const [sortRaw, setSort] = useState<Sort>(() => parseSort(initial.order));
  const [viewRaw, setView] = useState<ReqView>(() => parseReqView(initial.show));
  const sort = scope === "closed" ? null : sortRaw;
  const view = scope === "closed" ? "off" : viewRaw;
  const onSort = (k: SortKey) => setSort((s) => nextSort(s, k));
  const onView = () => setView(nextReqView);
  const [hint, setHint] = useState<string | null>(null); // "구금 확인" 설명을 펼친 사건

  // 패널이 이 사건들을 열 수 있게 등록 (새로고침·배정 뒤에도 최신 값으로)
  useEffect(() => register(rows), [rows, register]);

  // 고른 탭·조건·정렬·요건 표시를 주소에 남긴다 — 새로고침·뒤로 가기·링크 공유 때 그대로 (ADR-030·034).
  // 기록을 쌓지 않고 바꿔 쓰기만 해서, 뒤로 가기는 조건 하나하나가 아니라 이전 화면으로 간다.
  useEffect(() => {
    const p = new URLSearchParams();
    if (tab === "unassigned") p.set("unassigned", "1");
    else if (tab === "mine") p.set("tab", "mine");
    else if (tab !== "all") p.set("status", tab);
    if (q.trim()) p.set("q", q.trim());
    if (country) p.set("country", country);
    if (reason) p.set("reason", reason);
    if (assignee) p.set("assignee", assignee);
    if (detainedOnly) p.set("detained", "1");
    if (sort) p.set("order", sortParam(sort));
    if (view !== "off") p.set("show", view);
    const qs = p.toString();
    const next = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    if (next !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(null, "", next);
  }, [tab, q, country, reason, assignee, detainedOnly, sort, view]);

  const ago = (iso: string | null) => {
    if (!iso) return MISSING;
    const d = daysBetween(iso, today);
    return d <= 0 ? "오늘" : d === 1 ? "어제" : `${d}일 전`;
  };

  // 화면 범위 (배정된 사건 = 내 담당 중 종결 전, 접수 사건 = 종결 전, 과거 사건 = 종결)
  const base = useMemo(
    () =>
      rows.filter((r) =>
        scope === "mine"
          ? r.status !== "closed" && r.assigneeId === me.id
          : scope === "open"
            ? r.status !== "closed"
            : scope === "closed"
              ? r.status === "closed"
              : true,
      ),
    [rows, scope, me.id],
  );

  const countries = useMemo(
    () => [...new Set(base.map((r) => r.country).filter((c): c is string => !!c))].sort((a, b) => a.localeCompare(b, "ko")),
    [base],
  );
  const people = useMemo(
    () => [...new Set(base.map((r) => r.assignee).filter((p): p is string => !!p))].sort((a, b) => a.localeCompare(b, "ko")),
    [base],
  );

  const inTab = (r: CaseRow, t: string) =>
    t === "all" ? true : t === "unassigned" ? !r.assigneeId : t === "mine" ? r.assigneeId === me.id : r.status === t;

  const needle = q.trim().toLowerCase();
  const narrowed = base.filter(
    (r) =>
      (!needle ||
        r.case_no.toLowerCase().includes(needle) ||
        r.raw_text.toLowerCase().includes(needle) ||
        (r.language ?? "").toLowerCase().includes(needle)) &&
      (!country || (country === "__missing__" ? !r.country : r.country === country)) &&
      (!reason || r.reason === reason) &&
      (!assignee || (assignee === "__none__" ? !r.assigneeId : r.assignee === assignee)) &&
      (!detainedOnly || r.detained),
  );

  const TABS: [string, string][] =
    scope === "closed"
      ? [
          ["all", "전체"], // "내가 맡았던" 탭은 없앰 (ADR-039)
        ]
      : [
          ["all", "전체"],
          ["new", "신규"],
          ["reviewing", "검토 중"],
          ["needs_info", "보완 요청"],
          ["in_progress", "진행 중"],
          ...(scope === "open" || scope === "all" ? ([["unassigned", "미배정"]] as [string, string][]) : []),
          ...(scope === "all" ? ([["closed", "종결"]] as [string, string][]) : []),
        ];

  // 탭·찾기·조건으로 거른 뒤 정렬한다. 머리글 정렬이 없으면 기본 순서(구금 먼저 · 최근 접수 순, 과거 사건은 최근 종결 순).
  const shown = narrowed.filter((r) => inTab(r, tab));
  const sorted = sort
    ? sortRows(shown, sort)
    : shown.sort((a, b) =>
        scope === "closed"
          ? (b.closed_at ?? "").localeCompare(a.closed_at ?? "") || b.case_no.localeCompare(a.case_no)
          : Number(b.detained) - Number(a.detained) ||
            (b.received_at ?? "").localeCompare(a.received_at ?? "") ||
            b.case_no.localeCompare(a.case_no),
      );

  // 단축키 j·k: 목록의 다음·이전 사건을 가운데 패널에 연다 (ADR-030). 글자를 입력하는 중에는 쓰지 않는다.
  const order = sorted.map((r) => r.id).join(",");
  useEffect(() => {
    const ids = order ? order.split(",") : [];
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.key !== "j" && e.key !== "k") || ids.length === 0) return;
      if ((e.target as HTMLElement | null)?.closest("input, textarea, select, [contenteditable='true']")) return;
      const i = ids.indexOf(activeId ?? "");
      const n = i < 0 ? 0 : e.key === "j" ? Math.min(ids.length - 1, i + 1) : Math.max(0, i - 1);
      open(ids[n]);
      document.querySelector(`[data-case-row="${ids[n]}"]`)?.scrollIntoView({ block: "nearest" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [order, activeId, open]);

  // 여러 건 배정: 접수 사건·찾기 결과에서 미배정·종결 전 사건만 고를 수 있다
  const canPick = (r: CaseRow) => (scope === "open" || scope === "all") && !r.assigneeId && r.status !== "closed";
  const pickable = new Set(sorted.filter(canPick).map((r) => r.id));
  const chosen = picked.filter((id) => pickable.has(id));

  // 머리 설명
  const detainedMine = base.filter((r) => r.detained);
  const unassigned = base.filter((r) => !r.assigneeId);
  const durations = base.filter((r) => r.closed_at && r.received_at).map((r) => daysBetween(r.received_at!, r.closed_at!));
  const summary =
    scope === "mine"
      ? `${me.name}님에게 배정된 ${base.length}건` +
        (detainedMine.length ? ` · 먼저 볼 구금 표시 ${detainedMine.length}건: ${detainedMine.map((r) => r.case_no).join(", ")}` : "")
      : scope === "open"
        ? `종결 전 ${base.length}건 · 미배정 ${unassigned.length}건` + (unassigned.some((r) => r.detained) ? " · 미배정 중 구금 표시가 있습니다" : "")
        : scope === "closed"
          ? `종결 ${base.length}건` +
            (durations.length ? ` · 접수부터 종결까지 평균 ${Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)}일` : "")
          : `"${initial.q ?? ""}" 찾은 결과 ${narrowed.length}건`;

  // 요건 이름을 누르면 그 사건 상세정보의 보완 요청 칸으로, 그 항목을 골라 둔 채 (ADR-034, detail-focus.ts)
  // open은 세 번째 인자 focus를 받는다(case-panel.tsx). PanelState 타입에 focus가 들어가면 이 맞춤은 지워도 된다.
  const pickItem = (id: string, i: number) => open(id, "detail", { section: "request", item: CELL_ITEMS[i] });

  return (
    <div className="@container flex min-h-full flex-col">
      <header className="px-6 pt-6">
        <h1 className="text-2xl font-bold leading-8">{heading}</h1>
        <p className="mt-1 text-sm text-muted">{summary}</p>
        <Legend scope={scope} />
      </header>

      <div className="mx-6 mt-4 flex gap-6 overflow-x-auto overflow-y-hidden border-b border-[#E5E8EE]">
        {TABS.map(([k, label]) => {
          const on = tab === k;
          return (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              onClick={() => setTab(k)}
              className={`-mb-px h-10 shrink-0 whitespace-nowrap border-b-2 text-sm ${on ? "border-brand font-semibold text-ink" : "border-transparent text-muted hover:text-ink"}`}
            >
              {label} <span className="tabular-nums">{narrowed.filter((r) => inTab(r, k)).length}</span>
            </button>
          );
        })}
      </div>

      {scope !== "mine" && (
        <div className="flex flex-wrap items-center gap-2 px-6 pb-1.5 pt-3.5" data-link-menu="off">
          <label className="flex h-8 w-60 max-w-full items-center gap-2 rounded-lg border border-[#CBD2DC] px-2.5 text-muted">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <circle cx="11" cy="11" r="7" />
              <path d="M21 21l-4.3-4.3" />
            </svg>
            <span className="sr-only">목록 안에서 찾기</span>
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={scope === "closed" ? "원문 글자 그대로 찾기, 예: 이의신청" : "목록 안에서 찾기"}
              className="min-w-0 grow bg-transparent text-[13px] text-ink outline-none"
            />
          </label>
          <label className="sr-only" htmlFor="f-country">국가</label>
          <select id="f-country" value={country} onChange={(e) => setCountry(e.target.value)} className={field}>
            <option value="">국가 전체</option>
            {countries.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
            <option value="__missing__">국가 미입력</option>
          </select>
          <label className="sr-only" htmlFor="f-reason">사유</label>
          <select id="f-reason" value={reason} onChange={(e) => setReason(e.target.value)} className={field}>
            <option value="">사유 전체</option>
            {REASONS.map((r) => (
              <option key={r} value={r}>{REASON_LABEL[r]}</option>
            ))}
          </select>
          {scope !== "closed" && (
            <>
              <label className="sr-only" htmlFor="f-assignee">담당자</label>
              <select id="f-assignee" value={assignee} onChange={(e) => setAssignee(e.target.value)} className={field}>
                <option value="">담당자 전체</option>
                {people.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
                <option value="__none__">미배정</option>
              </select>
              <label className="flex h-8 items-center gap-1.5 whitespace-nowrap text-[13px]">
                <input type="checkbox" checked={detainedOnly} onChange={(e) => setDetainedOnly(e.target.checked)} className="accent-[#B3262A]" />
                구금만
              </label>
            </>
          )}
          <span className="ml-auto whitespace-nowrap text-[13px] text-muted">{sortNote(sort, scope === "closed")}</span>
        </div>
      )}

      {chosen.length > 0 && (
        <div className="mx-6 mt-2 flex flex-wrap items-center gap-3 rounded-lg bg-brand-soft px-3 py-2 text-[13px]" data-link-menu="off">
          <span className="font-medium tabular-nums">미배정 {chosen.length}건 고름</span>
          <AssignButton
            onAssign={() => {
              assignMany(chosen);
              setPicked([]);
            }}
            pending={assigning}
            className={`${btn} h-7 font-medium disabled:opacity-60`}
          />
          <button type="button" onClick={() => setPicked([])} className="text-muted hover:text-ink hover:underline">
            고르기 해제
          </button>
        </div>
      )}

      {/* 정렬·요건 표시가 바뀌면 화면 읽기 프로그램에 알린다 */}
      {scope !== "closed" && (
        <p className="sr-only" aria-live="polite">
          {sortNote(sort)}
          {view === "missing" ? " · 불충족 요건 표시" : view === "found" ? " · 충족 요건 표시" : ""}
        </p>
      )}

      <div className="min-h-0 grow">
        {scope !== "closed" && <CompactControls sort={sort} onSort={onSort} view={view} onView={onView} />}
        <div role="table" aria-label={heading}>
          <div role="rowgroup">
            <div role="row" className={`hidden ${GRID[scope]} items-center gap-4 px-6 py-1.5 text-[13px] text-muted @[720px]:grid`}>
              {scope === "closed" ? (
                <>
                  <div role="columnheader" className="flex h-7 items-center">사건</div>
                  <div role="columnheader" className="flex h-7 items-center">접수일</div>
                  <div role="columnheader" className="flex h-7 items-center">종결일</div>
                  <div role="columnheader" className="flex h-7 items-center">걸린 기간</div>
                  <div role="columnheader" className="flex h-7 items-center">담당자</div>
                </>
              ) : (
                <>
                  <SortHeader k="case" label="사건" sort={sort} onSort={onSort} />
                  <div role="columnheader" className="flex min-w-0">
                    <ReqViewButton view={view} onNext={onView} className="-mx-1.5" />
                  </div>
                  {scope !== "mine" && (
                    <div role="columnheader" className="flex h-7 items-center">
                      담당자
                    </div>
                  )}
                  <SortHeader k="status" label="상태" sort={sort} onSort={onSort} />
                  <SortHeader k="received" label="접수" sort={sort} onSort={onSort} end />
                </>
              )}
            </div>
          </div>
          {sorted.length > 0 && (
            <ul role="rowgroup">
              {sorted.map((r) => (
                <li
                  key={r.id}
                  role="row"
                  data-case-row={r.id}
                  onClick={onRowClick(() => open(r.id))}
                  className={`grid ${CARD[scope]} ${GRID[scope]} cursor-pointer items-start gap-x-3 gap-y-1.5 border-t border-line-soft px-6 py-3 @[720px]:min-h-[64px] @[720px]:items-center @[720px]:gap-4 @[720px]:py-0 ${activeId === r.id ? "bg-[#FFF7DC]" : "hover:bg-[#FAFBFC]"}`}
                >
                  <div role="cell" className={`min-w-0 @[720px]:py-2 ${scope === "closed" ? "col-span-3 @[720px]:col-span-1" : ""}`}>
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] font-semibold">
                      {(scope === "open" || scope === "all") && (
                        <span className="flex w-4 shrink-0 justify-center">
                          {canPick(r) && (
                            <input
                              type="checkbox"
                              checked={chosen.includes(r.id)}
                              onChange={(e) => setPicked((p) => (e.target.checked ? [...p, r.id] : p.filter((x) => x !== r.id)))}
                              aria-label={`${r.case_no} 고르기 — 여러 건 배정`}
                              className="size-3.5 accent-[#2C4059]"
                            />
                          )}
                        </span>
                      )}
                      <button type="button" onClick={() => open(r.id)} className="whitespace-nowrap hover:underline" aria-label={`${r.case_no} 열기`}>
                        {r.case_no}
                      </button>
                      {r.detained && <span className="shrink-0 rounded-md bg-[#FDE3E3] px-1.5 py-px text-xs font-medium text-[#B3262A]">구금</span>}
                      {!r.detained && r.detentionHint && r.status !== "closed" && (
                        // 툴팁에만 있던 설명을 눌러서도 볼 수 있게 — 키보드·터치 (ADR-034)
                        <button
                          type="button"
                          onClick={() => setHint((h) => (h === r.id ? null : r.id))}
                          aria-expanded={hint === r.id}
                          aria-controls={`hint-${r.id}`}
                          title={`원문의 "${r.detentionHint}" — 구금 여부를 확인하세요`}
                          className="shrink-0 cursor-pointer rounded-md bg-[#FDE7DC] px-1.5 py-px text-xs font-medium text-[#A3461A] hover:ring-1 hover:ring-inset hover:ring-[#E9B08F]"
                        >
                          구금 확인
                        </button>
                      )}
                    </p>
                    <p className="mt-1 truncate text-[13px] text-muted">
                      {r.country ?? "국가 미입력"} · {r.reasonLabel ?? "사유 미입력"} · {r.language ?? "언어 미입력"}
                    </p>
                    {!r.detained && r.detentionHint && r.status !== "closed" && (
                      <p id={`hint-${r.id}`} hidden={hint !== r.id} className="mt-1 text-xs text-[#A3461A]">
                        원문에 &ldquo;{r.detentionHint}&rdquo; 낱말이 있습니다. 구금 여부를 확인하세요.
                      </p>
                    )}
                  </div>
                  {scope === "closed" ? (
                    <>
                      <div role="cell" className="text-[13px] tabular-nums text-muted">
                        <span className={CARD_LABEL}>접수일</span>
                        {r.received_at ?? MISSING}
                      </div>
                      <div role="cell" className="text-[13px] tabular-nums text-muted">
                        <span className={CARD_LABEL}>종결일</span>
                        {r.closed_at ?? MISSING}
                      </div>
                      <div role="cell" className="text-[13px] tabular-nums">
                        <span className={CARD_LABEL}>걸린 기간</span>
                        {r.closed_at && r.received_at ? (
                          <>
                            {daysBetween(r.received_at, r.closed_at)}
                            <span className="text-muted">일</span>
                          </>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </div>
                      <div role="cell" className="col-span-3 min-w-0 @[720px]:col-span-1">
                        <Person name={r.assignee} />
                      </div>
                    </>
                  ) : (
                    <>
                      <ReqCell cells={r.cells} view={view} onPick={(i) => pickItem(r.id, i)} className="col-span-2 @[720px]:col-span-1" />
                      {scope !== "mine" && (
                        <div role="cell" className="min-w-0 self-center">
                          {/* "나에게 배정"은 미배정 사건에서만 — 남이 맡은 사건을 가져오는 것은 관리자만 (ADR-041) */}
                          {r.assigneeId ? (
                            <Person name={r.assignee ?? "이름 없음"} />
                          ) : r.status !== "closed" ? (
                            <AssignButton onAssign={() => assign(r.id)} pending={assigning} className={`${btn} h-7 font-medium disabled:opacity-60`} />
                          ) : (
                            <span className="text-[13px] text-muted">미배정</span>
                          )}
                        </div>
                      )}
                      <div role="cell" className="col-start-2 row-start-1 justify-self-end @[720px]:col-start-auto @[720px]:row-start-auto @[720px]:justify-self-start">
                        <span className={`inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ${PILL[r.status]}`}>
                          {STATUS_LABEL[r.status]}
                        </span>
                      </div>
                      <div role="cell" className="col-start-2 self-center justify-self-end whitespace-nowrap text-right text-[13px] text-muted @[720px]:col-start-auto">
                        <span className="@[720px]:hidden">접수 </span>
                        {ago(r.received_at)}
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        {sorted.length === 0 && (
          <p className="border-t border-line-soft px-6 py-10 text-center text-muted">
            {base.length === 0 ? "아직 사건이 없습니다." : "조건에 맞는 사건이 없습니다. 탭이나 조건을 바꿔 보세요."}
          </p>
        )}
      </div>
      {assignError && (
        <p role="alert" className="border-t border-line-soft px-6 py-2 text-[13px] text-red-700">
          {assignError}
        </p>
      )}
      <p className="border-t border-line-soft px-6 py-3 text-[13px] tabular-nums text-muted">
        {sorted.length}건 표시 / {base.length}건
      </p>
    </div>
  );
}

// 목록 위 "표시 설명" — 툴팁에만 있던 설명을 터치 화면에서도 볼 수 있게 (ADR-030). 펼침 버튼은 aria-expanded (ADR-034).
function Legend({ scope }: { scope: Scope }) {
  const [shown, setShown] = useState(false);
  const kbd = "rounded border border-line bg-white px-1";
  return (
    <div className="mt-2 text-[13px]">
      <button
        type="button"
        onClick={() => setShown((v) => !v)}
        aria-expanded={shown}
        aria-controls="board-legend"
        className="inline-flex cursor-pointer items-center gap-1 text-muted hover:text-ink"
      >
        <span className="flex h-4 w-4 items-center justify-center rounded-full border border-current text-[10px] font-semibold" aria-hidden>
          ?
        </span>
        표시 설명
      </button>
      <dl
        id="board-legend"
        hidden={!shown}
        className="mt-2 grid max-w-3xl gap-2 rounded-lg border border-line bg-canvas/60 p-3 text-ink-soft @[560px]:grid-cols-[112px_minmax(0,1fr)]"
      >
        {scope !== "closed" && (
          <>
            <dt className="font-medium text-ink">충족 요건 · 불충족 요건</dt>
            <dd>
              칸 6개는 {ITEM_LABELS.join(" · ")}입니다. 원문에서 해당 낱말을 찾으면 충족 요건과 노란 칸, 못 찾으면 불충족 요건과 빨간 테두리
              칸입니다. 낱말을 찾은 결과일 뿐 내용이 충분한지는 판단하지 않습니다. 머리글을 누를 때마다 전체, 불충족 요건, 충족 요건 순으로
              칸에 보이는 요건이 바뀌고 사건 줄은 그대로입니다. 요건 이름을 누르면 그 사건 상세정보의 보완 요청 칸이 그 항목으로 열립니다. 배지
              색은 6칸 모두 찾으면 초록, 4~5칸 노랑, 3칸 이하 빨강입니다.
            </dd>
            <dt className="font-medium text-ink">정렬</dt>
            <dd>
              사건 · 상태 · 접수 머리글을 누르면 정렬합니다. 한 번 더 누르면 반대로, 세 번째에는 기본 순서인 구금 먼저 · 최근 접수 순으로
              돌아갑니다. 사건은 번호 순, 상태는 신규 → 검토 중 → 보완 요청 → 진행 중 순이고 같은 상태는 접수가 오래된 사건이 위입니다. 접수는
              오래된 순이 먼저입니다. 목록이 좁으면 목록 위 정렬 줄을 씁니다.
            </dd>
          </>
        )}
        <dt className="font-medium text-ink">구금 · 구금 확인</dt>
        <dd>
          <b className="font-medium text-[#B3262A]">구금</b>은 실무자가 구금 중으로 정한 사건, <b className="font-medium text-[#A3461A]">구금 확인</b>은
          원문에 구금을 뜻하는 낱말이 있어 확인이 필요한 사건입니다. 확정된 것은 아니고, 구금 확인을 누르면 찾은 낱말이 보입니다. 종결 전 목록의
          기본 순서에서는 구금 사건이 맨 위에 옵니다.
        </dd>
        <dt className="font-medium text-ink">상태</dt>
        <dd>신규 → 검토 중 → 보완 요청 → 진행 중 → 종결. 종결한 사건은 사건 기록 DB로 옮겨집니다.</dd>
        <dt className="font-medium text-ink">단축키</dt>
        <dd>
          <kbd className={kbd}>j</kbd> <kbd className={kbd}>k</kbd> 다음·이전 사건 열기, <kbd className={kbd}>[</kbd> <kbd className={kbd}>]</kbd> 열어
          둔 탭 옮기기, <kbd className={kbd}>x</kbd> 지금 탭 닫기. 글자를 입력하는 중에는 꺼집니다.
        </dd>
      </dl>
    </div>
  );
}

function Person({ name }: { name: string | null }) {
  if (!name) return <span className="text-[13px] text-muted">미배정</span>;
  return (
    <span className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-[13px]">
      <span className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${tintOf(name)}`}>
        {name.slice(0, 1)}
      </span>
      <span className="truncate">{name}</span>
    </span>
  );
}
