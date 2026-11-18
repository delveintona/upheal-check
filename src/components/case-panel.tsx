"use client";

import { CaseDetailBlocks } from "./case-detail-blocks";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { assignToMe, loadCaseRows } from "@/app/(staff)/case-actions";
import { ITEM_LABELS } from "@/lib/classify";
import { MISSING, STATUS_LABEL } from "@/lib/labels";
import type { CaseRow } from "@/lib/case-rows";
import type { DetailFocus } from "@/lib/detail-focus";
import { PANEL_MAX_TABS } from "@/lib/panel-limits";
import type { Status } from "@/lib/types";

// 사건 패널 — 관계자 화면 모두에 붙는 공통 틀 (ADR-021·022·027). 목록 오른쪽에 둔다(ADR-038 — 예전엔 사이드바와 목록 사이 '가운데').
// 사건을 누르면 여기에 사건 하나당 탭 하나로 열리고, 탭 아래에서 접수 정보 · 사건 비교 · 원본 · 상세정보를 골라 본다.
// 메뉴를 옮겨 다녀도 열어 둔 탭이 남는다. 사건 데이터는 목록 화면이 등록해 둔 것을 쓴다(register).
// 저장·수정은 상세정보(사건 상세 화면과 같은 칸)가 맡는다.

export type PanelView = "info" | "related" | "raw" | "detail";
type Tab = { id: string; view: PanelView; focus?: DetailFocus }; // focus: 상세정보를 열 때 내려갈 곳 (ADR-034)
export type RelMode = "country" | "reason" | "lang" | "doc";

const MAX_TABS = PANEL_MAX_TABS;
const VIEWS: [PanelView, string][] = [
  ["info", "접수 정보"],
  ["related", "사건 비교"],
  ["raw", "원본"],
  ["detail", "상세정보"],
];
// 사건 패널 너비 (넓은 화면, 왼쪽 경계를 끌어서 바꾼다)
// 기본은 화면 비율 — 목록 7 : 패널 3 (예전 4 : 6은 패널이 너무 커서 반으로 줄였다). 끌어서 바꾼 뒤에만 픽셀 값을 쓴다
const WIDTH_RATIO = 30;
const WIDTH_MIN = 300;
const LIST_MIN = 420; // 목록이 이보다 좁아지지 않게

export const PILL: Record<Status, string> = {
  new: "bg-brand-soft text-brand-ink",
  reviewing: "bg-[#EEF0F4] text-ink-soft",
  needs_info: "bg-[#FDE7DC] text-[#A3461A]",
  in_progress: "bg-[#E4E9F0] text-ink",
  closed: "bg-white text-muted ring-1 ring-inset ring-[#DDE2E9]",
};

// 우측 패널 숨기기·펼치기 아이콘 — 사이드바 버튼(staff-shell.tsx)의 아이콘을 좌우로 뒤집은 것: 칸막이가 오른쪽, 화살표는 움직일 방향
function PanelIcon({ shown }: { shown: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M15 4v16" />
      {shown ? <path d="M9 10l2 2-2 2" /> : <path d="M11 10l-2 2 2 2" />}
    </svg>
  );
}

// 나에게 배정 — 누르면 "배정 확정 / 취소"로 한 번 더 묻는다 (ADR-029)
export function AssignButton({ onAssign, pending, className }: { onAssign: () => void; pending: boolean; className: string }) {
  const [asking, setAsking] = useState(false);
  const [started, setStarted] = useState(false); // 배정 중 표시는 누른 줄에만
  if (!asking)
    return (
      <button type="button" onClick={() => setAsking(true)} disabled={pending} className={className}>
        {pending && started ? "배정 중…" : "나에게 배정"}
      </button>
    );
  return (
    <span className="flex items-center gap-1" onKeyDown={(e) => e.key === "Escape" && setAsking(false)}>
      <button
        type="button"
        autoFocus
        onClick={() => {
          setAsking(false);
          setStarted(true);
          onAssign();
        }}
        className="h-7 whitespace-nowrap rounded-lg bg-ink px-2.5 text-[13px] font-medium text-white hover:bg-accent-dark"
      >
        배정 확정
      </button>
      <button
        type="button"
        aria-label="배정 취소"
        title="취소"
        onClick={() => setAsking(false)}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#CBD2DC] bg-white text-muted hover:bg-canvas"
      >
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </span>
  );
}

// 줄 전체를 눌러 열기 — 줄 안의 버튼·링크·입력칸을 누른 때와 글자를 고르는 중일 때는 빼고
export function onRowClick(fn: () => void) {
  return (e: React.MouseEvent) => {
    if ((e.target as Element).closest("button, a, input, select, textarea, label")) return;
    if (window.getSelection()?.toString()) return;
    fn();
  };
}

// 열어 둔 탭·너비·숨김을 이 브라우저 탭(sessionStorage)에 남겨 새로고침해도 그대로 (ADR-030).
// 사건 번호만 남기고 원문 등 사건 내용은 저장하지 않는다 — 다시 열 때 서버에서 불러온다(loadCaseRows).
const STORE = "apro:panel2"; // 너비를 비율 기본값으로 바꾸면서 예전 저장값(픽셀)은 버린다
type Saved = { tabs: Tab[]; active: number; width: number | null; hidden: boolean; pinned?: boolean };
function loadSaved(): Saved | null {
  if (typeof window === "undefined") return null;
  try {
    const v = JSON.parse(sessionStorage.getItem(STORE) ?? "null") as Saved | null;
    return v && Array.isArray(v.tabs) ? v : null;
  } catch {
    return null;
  }
}
const noSubscribe = () => () => {};

type PanelState = {
  activeId: string | null;
  open: (id: string, view?: PanelView, focus?: DetailFocus) => void;
  openMany: (ids: string[]) => void; // 여러 사건을 탭으로 한 번에 — 대시보드 "배정받은 사건"
  register: (rows: CaseRow[]) => void;
  assign: (id: string) => void;
  assignMany: (ids: string[]) => void;
  assigning: boolean;
  assignError: string | null;
  fold: (on: boolean) => void; // 사건 패널 접기·펼치기 (화면이 부탁할 때)
};

const PanelContext = createContext<PanelState | null>(null);

export function usePanel() {
  const ctx = useContext(PanelContext);
  if (!ctx) throw new Error("usePanel은 PanelProvider 안에서만 씁니다");
  return ctx;
}

// 이 화면이 보이는 동안 사건 패널을 접어 둔다 (대시보드). 화면을 떠나면 다시 펼친다.
export function PanelAutoFold() {
  const { fold } = usePanel();
  useEffect(() => {
    fold(true);
    return () => fold(false);
  }, [fold]);
  return null;
}

export function PanelProvider({ children }: { children: React.ReactNode }) {
  // 저장해 둔 패널 상태는 브라우저에서만 읽는다. 서버 화면과 어긋나지 않게 패널은 화면이 붙은 뒤(mounted)에 그린다.
  const [saved] = useState(loadSaved);
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false);
  // 탭 목록과 선택 위치는 함께 바뀌므로 한 상태로 둔다
  const [{ tabs, active }, setPanel] = useState<{ tabs: Tab[]; active: number }>(() => ({
    tabs: (saved?.tabs ?? []).slice(-MAX_TABS).map(({ id, view }) => ({ id, view })),
    active: Math.max(0, Math.min(saved?.active ?? 0, (saved?.tabs.length ?? 1) - 1)),
  }));
  const setActive = (i: number) => setPanel((p) => ({ ...p, active: i }));
  const setView = (view: PanelView, focus?: DetailFocus) =>
    setPanel((p) => ({ ...p, tabs: p.tabs.map((t, i) => (i === p.active ? { ...t, view, focus } : t)) }));
  // 접수 정보의 "자세히 · 수정"으로 상세정보에 왔으면 그 제목으로 초점을 옮긴다 — 누른 버튼이 사라져 초점을 잃지 않게
  const focusDetailHead = useRef(false);
  // 열어 둔 사건이 없으면 가운데 패널 자리를 아예 비운다 — 빈 안내만 띄운 채 폭을 차지하지 않게 (ADR-029)
  const hasTabs = mounted && tabs.length > 0;
  // 넓히기 = 목록 숨기기. 탭이 없으면 넓힐 것도 없으므로 원래 크기로 본다 (탭을 다 닫았을 때 목록이 사라진 채 남던 오류)
  const [expandedRaw, setExpanded] = useState(false);
  const expanded = expandedRaw && hasTabs;
  // 주소(usePathname)는 여기서 읽지 않는다 — 모든 화면을 감싸는 곳에서 읽으면 메뉴를 눌러도 화면이 안 넘어갔다.
  // 대시보드는 자기 화면에서 PanelAutoFold로 접기를 부탁한다 (ADR-045)
  const [hidden, setHidden] = useState(saved?.hidden ?? false); // 사건 패널 숨기기
  const [width, setWidth] = useState<number | null>(saved?.width ?? null); // null = 기본 비율
  // 원본을 목록 칸 자리에 띄워 두기 (탭을 끌어 놓거나 버튼으로) — 칸은 둘(원본 | 패널)로 유지된다. 사건 탭을 바꿔도 그 사건의 원본이 따라온다
  const [pinned, setPinned] = useState(saved?.pinned ?? false);
  const [dragRaw, setDragRaw] = useState(false); // 원본 탭을 끄는 중 — 놓을 자리를 보인다
  const boxRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState<Map<string, CaseRow>>(new Map());
  const [relBy, setRelBy] = useState<RelMode[]>(["country", "reason"]); // 처음엔 같은 국가 + 같은 사유, 끄면 넓어짐 (ADR-038, QA 6)
  const [assigning, startAssign] = useTransition();
  const [assignError, setAssignError] = useState<string | null>(null);

  // 넓힌 채로 사이드바 메뉴 등 다른 화면 링크를 누르면 원래 크기로 돌아가 그 화면이 보이게 한다
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      // 패널 안 링크도 포함 — 넓힌 채 누르면 바뀐 화면이 목록 자리에 가려져 아무 변화가 없어 보였다 (ADR-038)
      const a = (e.target as Element | null)?.closest?.("a[href^='/']");
      if (a) setExpanded(false);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  // 목록 화면이 불러온 사건을 기억해 둔다 — 다른 메뉴로 옮겨도 열어 둔 탭을 계속 보여 주려고
  const register = useCallback((list: CaseRow[]) => {
    setRows((prev) => {
      const next = new Map(prev);
      for (const r of list) next.set(r.id, r);
      return next;
    });
  }, []);

  // focus: 상세정보를 열 때 내려갈 곳(예: 목록의 불충족 요건 → 보완 요청 칸, 그 항목 골라 둠)
  const open = useCallback((id: string, view: PanelView = "info", focus?: DetailFocus) => {
    setHidden(false);
    setPanel((p) => {
      const i = p.tabs.findIndex((t) => t.id === id);
      if (i >= 0) return { tabs: p.tabs.map((t, j) => (j === i ? { ...t, view, focus } : t)), active: i };
      const next = [...p.tabs, { id, view, focus }].slice(-MAX_TABS); // 너무 많으면 가장 오래된 탭부터 닫는다
      return { tabs: next, active: next.length - 1 };
    });
  }, []);

  // 여러 사건을 탭으로 한 번에 연다 (대시보드 "배정받은 사건"). 넘겨받은 순서대로 앞에 두고 첫 사건을 고른다.
  // 탭은 MAX_TABS까지 — 넘치면 넘겨받은 것 먼저, 남는 자리에 열어 두었던 탭을 최근 것부터 남긴다.
  const openMany = useCallback((ids: string[]) => {
    const want = [...new Set(ids)].slice(0, MAX_TABS);
    if (!want.length) return;
    setHidden(false);
    setPanel((p) => {
      const mine = want.map((id) => p.tabs.find((t) => t.id === id) ?? { id, view: "info" as PanelView });
      const room = MAX_TABS - mine.length;
      const kept = room > 0 ? p.tabs.filter((t) => !want.includes(t.id)).slice(-room) : [];
      return { tabs: [...mine, ...kept], active: 0 };
    });
  }, []);

  const close = (i: number) =>
    setPanel((p) => {
      const next = p.tabs.filter((_, j) => j !== i);
      const active = i < p.active ? p.active - 1 : Math.min(p.active, Math.max(0, next.length - 1));
      return { tabs: next, active };
    });

  const assign = useCallback((id: string) => {
    setAssignError(null);
    startAssign(async () => {
      const res = await assignToMe(id);
      if (!res.ok) setAssignError(res.message ?? "배정하지 못했습니다");
    });
  }, []);

  // 여러 건 한 번에 배정 — 하나씩 차례로, 실패하면 멈추고 알린다 (ADR-030)
  const assignMany = useCallback((ids: string[]) => {
    setAssignError(null);
    startAssign(async () => {
      for (const id of ids) {
        const res = await assignToMe(id);
        if (!res.ok) {
          setAssignError(res.message ?? "배정하지 못했습니다");
          break;
        }
      }
    });
  }, []);

  // 패널 상태 남기기 (사건 번호·보기·너비·숨김만)
  useEffect(() => {
    try {
      sessionStorage.setItem(STORE, JSON.stringify({ tabs: tabs.map(({ id, view }) => ({ id, view })), active, width, hidden, pinned }));
    } catch {
      // 저장소를 못 쓰면 새로고침 때 처음 상태로 돌아갈 뿐이다
    }
  }, [tabs, active, width, hidden, pinned]);

  // 열어 둔 탭 중 아직 불러오지 않은 사건(새로고침 직후, 목록이 없는 화면)은 서버에서 불러온다
  const missing = tabs
    .filter((t) => !rows.has(t.id))
    .map((t) => t.id)
    .join(",");
  useEffect(() => {
    if (!missing) return;
    let alive = true;
    loadCaseRows(missing.split(","))
      .then((list) => alive && register(list))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [missing, register]);

  // 단축키: [ ] 이전·다음 탭, x 지금 탭 닫기 — 글자를 입력하는 중에는 쓰지 않는다
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (e.key === "[" || e.key === "]") {
        setPanel((p) => (p.tabs.length ? { ...p, active: (p.active + (e.key === "]" ? 1 : p.tabs.length - 1)) % p.tabs.length } : p));
      } else if (e.key === "x") {
        setPanel((p) => {
          if (!p.tabs.length) return p;
          const next = p.tabs.filter((_, j) => j !== p.active);
          return { tabs: next, active: Math.min(p.active, Math.max(0, next.length - 1)) };
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const clampWidth = (w: number) =>
    Math.round(Math.min(Math.max(w, WIDTH_MIN), Math.max(WIDTH_MIN, (boxRef.current?.clientWidth ?? 1200) - LIST_MIN)));
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = width ?? sectionRef.current?.offsetWidth ?? 0;
    // 패널이 오른쪽에 있어 왼쪽으로 끌수록 넓어진다 (ADR-038)
    const move = (ev: PointerEvent) => setWidth(clampWidth(startW - (ev.clientX - startX)));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const tab = tabs[active];
  const current = tab ? (rows.get(tab.id) ?? null) : null;
  const value = useMemo<PanelState>(
    () => ({ activeId: mounted ? (current?.id ?? null) : null, open, openMany, register, assign, assignMany, assigning, assignError, fold: setHidden }),
    [mounted, current, open, openMany, register, assign, assignMany, assigning, assignError],
  );
  const all = useMemo(() => [...rows.values()], [rows]);

  // 탭 줄: 마우스 휠을 세로로 굴려도 옆으로 넘어가게 (탭이 넘칠 때만)
  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [hidden, hasTabs]);

  // 고른 탭이 가려져 있으면 보이게 옆으로 넘긴다
  useEffect(() => {
    const el = stripRef.current?.children[active] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active, tabs.length]);

  const iconBtn = "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-soft hover:bg-white";

  // 접어 두었거나(대시보드) 넓혔을 때는 목록 칸이 보이지 않으므로 띄우지 않는다
  const pinnedOn = pinned && !!current && !hidden && !expanded;
  // 원본을 목록 자리에 띄운다. 지금 화면이 원본이면 겹치지 않게 상세정보로 바꾼다
  const pinRaw = () => {
    setPinned(true);
    setDragRaw(false);
    setHidden(false);
    if (tab?.view === "raw") setView("detail");
  };

  return (
    <PanelContext.Provider value={value}>
      <div ref={boxRef} className="flex min-h-[calc(100vh-3.5rem)] flex-col overflow-hidden rounded-2xl lg:flex-row">
        {!hasTabs ? null : hidden ? (
          <div className="order-1 flex shrink-0 border-b border-[#E8EBF0] bg-panel px-2 py-1.5 lg:sticky lg:top-0 lg:order-3 lg:h-[calc(100vh-3.5rem)] lg:w-10 lg:flex-col lg:items-center lg:border-b-0 lg:border-l lg:px-0 lg:py-2">
            {/* 접어 둔 우측 패널을 펼치는 버튼 — 사이드바 숨기기/보이기 버튼과 같은 모양(같은 아이콘을 좌우로 뒤집음, 같은 크기·색) */}
            <button
              type="button"
              onClick={() => setHidden(false)}
              data-tip="우측 패널 펼치기"
              data-tip-align="end"
              className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-ink-soft hover:bg-white lg:h-auto lg:w-8 lg:flex-col lg:gap-2 lg:px-0 lg:py-2"
            >
              <PanelIcon shown={false} />
              <span className="lg:[text-orientation:upright] lg:[writing-mode:vertical-rl]">패널 펼치기</span>
            </button>
          </div>
        ) : (
          <section
            ref={sectionRef}
            aria-label="열어 둔 사건"
            style={
              {
                // 기본: 전체의 30%, 단 목록이 LIST_MIN보다 좁아지지 않고 패널이 WIDTH_MIN보다 좁아지지 않게
                "--panel-w":
                  width === null
                    ? `clamp(${WIDTH_MIN}px, ${WIDTH_RATIO}%, calc(100% - ${LIST_MIN}px))`
                    : `${width}px`,
              } as React.CSSProperties
            }
            className={`order-1 flex min-h-0 flex-col border-[#E8EBF0] bg-panel lg:sticky lg:top-0 lg:order-3 lg:h-[calc(100vh-3.5rem)] ${
              expanded ? "w-full" : "lg:w-[var(--panel-w)] lg:shrink-0"
            } ${expanded ? "" : "max-h-[70vh] border-b lg:max-h-none lg:border-b-0"}`}
          >
            <div className="flex min-h-12 shrink-0 items-start border-b border-[#E8EBF0] pl-3 pr-2">
              {/* 탭은 기본 너비에서 4개가 들어가는 크기(69px)까지 줄고, 5개부터는 옆으로 넘긴다.
                  스크롤 막대는 탭 아래에 붙고 머리 줄이 그만큼 늘어난다 — 탭이 위로 밀려 잘리던 오류 */}
              <div
                ref={stripRef}
                className="flex min-w-0 grow gap-0.5 overflow-x-auto overflow-y-hidden [scrollbar-width:thin]"
                role="tablist"
                aria-label="열어 둔 사건"
              >
                {tabs.map((t, i) => {
                  const r = rows.get(t.id);
                  const on = i === active;
                  const no = r?.case_no.replace(/^예시-/, "") ?? "";
                  return (
                    <div
                      key={t.id}
                      title={r?.case_no}
                      className={`flex h-12 min-w-[69px] max-w-[132px] flex-1 items-center border-b-2 ${on ? "border-[#EF7B3E]" : "border-transparent"}`}
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={on}
                        onClick={() => setActive(i)}
                        className={`h-full min-w-0 grow truncate pl-1.5 pr-0.5 text-left text-[13px] ${on ? "font-semibold text-ink" : "text-muted hover:text-ink"}`}
                      >
                        {no}
                      </button>
                      <button
                        type="button"
                        aria-label={`${r?.case_no ?? ""} 탭 닫기`}
                        onClick={() => close(i)}
                        className="flex h-6 w-5 shrink-0 items-center justify-center rounded-md text-muted hover:bg-white"
                      >
                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
                          <path d="M6 6l12 12M18 6L6 18" />
                        </svg>
                      </button>
                    </div>
                  );
                })}
              </div>
              <div className="ml-1 mt-2 flex shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setHidden(true);
                    setExpanded(false);
                  }}
                  data-tip="우측 패널 숨기기"
                  data-tip-align="end"
                  className={iconBtn}
                >
                  <span className="sr-only">우측 패널 숨기기</span>
                  <PanelIcon shown />
                </button>
                {tabs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setExpanded((v) => !v)}
                    aria-pressed={expanded}
                    data-tip={expanded ? "원래 크기로 — 목록 다시 보기" : "넓히기 — 목록 숨기기"}
                    data-tip-align="end"
                    className={`${iconBtn} hidden lg:flex`}
                  >
                    <span className="sr-only">{expanded ? "원래 크기로" : "넓히기"}</span>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      {expanded ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
                    </svg>
                  </button>
                )}
              </div>
            </div>

            {current && (
              <div className="flex shrink-0 items-center gap-2 border-b border-[#E8EBF0] px-3 py-2">
                <div className={`flex min-w-0 grow gap-1 rounded-[9px] bg-[#EBEEF2] p-[3px] ${expanded ? "max-w-[66%]" : ""}`} role="group" aria-label={`${current.case_no} 보기 고르기`}>
                  {VIEWS.map(([v, label]) => {
                    const isRaw = v === "raw";
                    const on = tab.view === v || (isRaw && pinnedOn);
                    return (
                      <button
                        key={v}
                        type="button"
                        aria-pressed={on}
                        // 원본 탭은 끌어서 목록 쪽·아래 화면에 놓으면 옆에 뜬다 (버튼으로도 된다 — 오른쪽 "원본 옆에 띄우기")
                        draggable={isRaw && !pinnedOn}
                        onDragStart={
                          isRaw
                            ? (e) => {
                                e.dataTransfer.setData("text/plain", "apro-raw");
                                e.dataTransfer.effectAllowed = "move";
                                setDragRaw(true);
                              }
                            : undefined
                        }
                        onDragEnd={isRaw ? () => setDragRaw(false) : undefined}
                        onClick={() => {
                          if (isRaw && pinnedOn) setPinned(false); // 옆에 띄운 원본을 닫고 이 탭에서 본다
                          setView(v);
                        }}
                        title={isRaw ? (pinnedOn ? "옆에 띄운 원본을 닫고 이 탭에서 보기" : "끌어서 목록 자리에 놓으면 원본이 뜹니다") : undefined}
                        className={`h-7 min-w-0 flex-1 truncate rounded-[7px] px-2 text-[13px] transition-colors ${isRaw && !pinnedOn ? "cursor-grab active:cursor-grabbing" : ""} ${on ? "bg-white font-semibold text-ink" : "text-muted hover:bg-white hover:text-ink"}`}
                      >
                        {label}
                        {isRaw && pinnedOn && <span className="ml-1 text-[11px] font-normal text-[#A3461A]">왼쪽</span>}
                      </button>
                    );
                  })}
                </div>
                {!pinnedOn && (
                  <button
                    type="button"
                    onClick={pinRaw}
                    data-tip="원본 띄우기 — 목록 자리에, 보던 화면과 나란히"
                    data-tip-align="end"
                    className={`${iconBtn} hidden lg:flex`}
                  >
                    <span className="sr-only">원본 옆에 띄우기</span>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <rect x="3" y="4" width="18" height="16" rx="2" />
                      <path d="M12 4v16" />
                    </svg>
                  </button>
                )}
              </div>
            )}

            <div className="min-h-0 grow overflow-y-auto p-5" role="tabpanel">
              <div className={expanded ? "w-full max-w-[880px]" : ""}>
                {!current && (
                  <p className="rounded-[10px] border border-dashed border-[#CBD2DC] p-4 text-[13px] leading-5 text-muted">
                    열어 둔 사건이 없습니다. 목록에서 사건을 누르면 여기에 탭으로 열립니다.
                  </p>
                )}
                {current && tab.view === "info" && (
                  <InfoTab
                    row={current}
                    onAssign={() => assign(current.id)}
                    onDetail={() => {
                      focusDetailHead.current = true;
                      setView("detail");
                    }}
                    assigning={assigning}
                    error={assignError}
                  />
                )}
                {current && tab.view === "related" && <RelatedCases row={current} rows={all} relBy={relBy} setRelBy={setRelBy} open={open} />}
                {current && tab.view === "raw" && <RawTab row={current} />}
                {current && tab.view === "detail" && (
                  <>
                    <h2
                      tabIndex={-1}
                      ref={(el) => {
                        if (!el || !focusDetailHead.current) return;
                        focusDetailHead.current = false;
                        el.focus();
                      }}
                      className="mb-3 text-base font-semibold focus:outline-none"
                    >
                      {current.case_no} 상세정보
                    </h2>
                    <CaseDetailBlocks key={current.id} id={current.id} focus={tab.focus} />
                  </>
                )}
              </div>
            </div>
          </section>
        )}
        {hasTabs && !hidden && !expanded && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="사건 패널 너비"
            aria-valuenow={width ?? undefined}
            aria-valuemin={WIDTH_MIN}
            tabIndex={0}
            title="끌어서 너비 바꾸기 · 두 번 누르면 원래 너비"
            onPointerDown={startResize}
            onDoubleClick={() => setWidth(null)}
            onKeyDown={(e) => {
              const now = width ?? sectionRef.current?.offsetWidth ?? 0;
              if (e.key === "ArrowLeft") setWidth(clampWidth(now + 24));
              if (e.key === "ArrowRight") setWidth(clampWidth(now - 24));
            }}
            className="hidden w-1.5 shrink-0 cursor-col-resize border-l border-[#E8EBF0] bg-panel outline-none hover:bg-[#E8EBF0] focus-visible:bg-[#E8EBF0] lg:sticky lg:top-0 lg:order-2 lg:block lg:h-[calc(100vh-3.5rem)]"
          />
        )}
        {/* 넓혔을 때는 목록을 감추기만 한다 — 고른 탭·조건이 그대로 남게 */}
        {/* 목록은 사이드바 바로 옆(왼쪽), 사건 패널은 오른쪽 (ADR-038). 휴대폰에서는 패널이 위 */}
        <div className={`relative order-2 min-w-0 grow lg:order-1 ${expanded ? "hidden" : ""}`}>
          <div className={pinnedOn ? "hidden" : ""}>{children}</div>
          {/* 원본을 놓으면 목록 칸 자리에 들어간다 (목록은 감추기만 해서 고른 조건이 그대로 남는다) */}
          {pinnedOn && current && <RawPane key={current.id} row={current} onClose={() => setPinned(false)} />}
          {dragRaw && current && !pinnedOn && <DropZone onDrop={pinRaw} className="inset-3" />}
        </div>
      </div>
    </PanelContext.Provider>
  );
}

// 원본 탭을 놓을 자리 — 위로 올라오면 색이 바뀐다
function DropZone({ onDrop, className }: { onDrop: () => void; className: string }) {
  const [over, setOver] = useState(false);
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onDrop();
      }}
      className={`absolute z-20 flex items-center justify-center rounded-2xl border-2 border-dashed text-sm font-semibold ${
        over ? "border-[#EF7B3E] bg-[#FFF3D6]/95 text-ink" : "border-[#CBD2DC] bg-white/85 text-muted"
      } ${className}`}
    >
      <span className="pointer-events-none text-center leading-6">
        여기에 놓으면
        <br />
        &lsquo;원본&rsquo;이 이 자리에 뜹니다
      </span>
    </div>
  );
}

// 옆에 띄운 원본 — 보던 화면(상세정보 등)과 나란히. 글자 크기를 키울 수 있고, 닫으면 원래 탭 모양으로 돌아간다.
function RawPane({ row, onClose }: { row: CaseRow; onClose: () => void }) {
  const [big, setBig] = useState(false);
  return (
    <aside
      aria-label={`${row.case_no} 원본`}
      className="flex max-h-[60vh] min-h-0 flex-col bg-white lg:sticky lg:top-0 lg:h-[calc(100vh-3.5rem)] lg:max-h-none"
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-[#E8EBF0] bg-[#FAFBFC] px-4 py-2">
        <h2 className="min-w-0 truncate text-sm font-semibold">{row.case_no} 원본</h2>
        <span className="hidden shrink-0 text-xs text-muted xl:inline">받은 그대로 · 고치지 않음</span>
        <div className="ml-auto flex shrink-0 items-center gap-1 whitespace-nowrap">
          <button
            type="button"
            aria-pressed={big}
            onClick={() => setBig((v) => !v)}
            className={`h-7 rounded-lg border px-2 text-xs font-medium ${big ? "border-ink bg-ink text-white" : "border-[#CBD2DC] bg-white text-ink-soft hover:bg-canvas"}`}
          >
            글자 크게
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-7 rounded-lg border border-[#CBD2DC] bg-white px-2 text-xs font-medium text-ink-soft hover:bg-canvas"
          >
            닫기
          </button>
        </div>
      </div>
      <div className="min-h-0 grow overflow-y-auto p-4">
        {row.detentionHint && !row.detained && (
          <p className="mb-3 rounded-lg bg-[#FDE7DC] px-3 py-2 text-xs text-[#A3461A]">
            원문에서 &ldquo;{row.detentionHint}&rdquo; 표현이 보입니다. 구금 여부를 확인하세요.
          </p>
        )}
        <div className={`whitespace-pre-wrap break-words font-serif ${big ? "text-[18px] leading-[1.9]" : "text-[15px] leading-[1.8]"}`}>
          {row.raw_text}
        </div>
      </div>
    </aside>
  );
}

function RawTab({ row }: { row: CaseRow }) {
  return (
    <>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">{row.case_no} 원본</h2>
        <span className="text-xs text-muted">받은 그대로 · 고치지 않음</span>
      </div>
      {row.detentionHint && !row.detained && (
        <p className="mt-3 rounded-lg bg-[#FDE7DC] px-3 py-2 text-xs text-[#A3461A]">
          원문에서 &ldquo;{row.detentionHint}&rdquo; 표현이 보입니다. 구금 여부를 확인하세요.
        </p>
      )}
      <div className="mt-3.5 whitespace-pre-wrap break-words rounded-[10px] border border-[#E8EBF0] bg-white p-[18px] font-serif text-base leading-[1.75]">
        {row.raw_text}
      </div>
    </>
  );
}

// 사건 비교 목록 — 사건 패널과 사건 상세 화면이 같이 쓴다 (ADR-029·038). views=false면 "원본 보기·사건 비교" 버튼을 뺀다.
export function RelatedCases({
  row,
  rows,
  relBy,
  setRelBy,
  open,
  views = true,
}: {
  row: CaseRow;
  rows: CaseRow[];
  relBy: RelMode[];
  setRelBy: (m: RelMode[]) => void;
  open: (id: string, view?: PanelView) => void;
  views?: boolean;
}) {
  // 조건 칩 — 여러 개를 고르면 모두 맞는 사건만, 하나도 안 고르면 모든 사건 (ADR-028)
  const same: Record<RelMode, (r: CaseRow) => boolean> = {
    country: (r) => !!row.country && r.country === row.country,
    reason: (r) => !!row.reason && r.reason === row.reason,
    lang: (r) => !!row.language && r.language === row.language,
    doc: (r) => row.hasDocs && r.hasDocs,
  };
  const related = rows
    .filter((r) => r.id !== row.id && relBy.every((m) => same[m](r)))
    .sort((a, b) => Number(a.status === "closed") - Number(b.status === "closed") || (b.received_at ?? "").localeCompare(a.received_at ?? ""));
  const NOTE: Record<RelMode, string> = {
    country: row.country ? `같은 국가: ${row.country}` : "국가가 비어 있어 비교할 수 없습니다",
    reason: row.reason ? `같은 사유: ${row.reasonLabel}` : "사유가 비어 있어 비교할 수 없습니다",
    lang: row.language ? `같은 언어: ${row.language}` : "언어가 비어 있어 비교할 수 없습니다",
    doc: row.hasDocs ? "서류를 함께 낸 사건" : "이 사건은 서류가 없어 비교할 수 없습니다",
  };
  const MODES: [RelMode, string][] = [
    ["country", "같은 국가"],
    ["reason", "같은 사유"],
    ["lang", "같은 언어"],
    ["doc", "같은 서류"],
  ];
  const toggle = (k: RelMode) => setRelBy(relBy.includes(k) ? relBy.filter((m) => m !== k) : MODES.map(([m]) => m).filter((m) => m === k || relBy.includes(m)));
  return (
    <>
      <h2 className="text-base font-semibold">{row.case_no}와 비교할 사건</h2>
      <p className="mt-1 text-[13px] text-muted">
        {relBy.length ? relBy.map((m) => NOTE[m]).join(" · ") : "조건 없이 모든 사건"} · {related.length}건
      </p>
      <div className="mb-3 mt-3.5 flex flex-wrap gap-1.5" role="group" aria-label="사건 비교 조건">
        {MODES.map(([k, label]) => {
          const on = relBy.includes(k);
          return (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(k)}
              className={`flex h-7 items-center gap-1 whitespace-nowrap rounded-full border px-3 text-[13px] ${
                on ? "border-transparent bg-brand-soft font-medium text-ink" : "border-[#CBD2DC] bg-white text-ink-soft hover:bg-canvas"
              }`}
            >
              {on && (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M5 12l5 5 9-10" />
                </svg>
              )}
              {label}
            </button>
          );
        })}
      </div>
      <ul>
        {related.map((r) => (
          <li key={r.id} onClick={onRowClick(() => open(r.id))} className="-mx-2 cursor-pointer rounded-lg border-t border-[#E8EBF0] px-2 py-3 hover:bg-white">
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => open(r.id)} className="text-sm font-semibold hover:underline">
                {r.case_no}
              </button>
              <span className={`whitespace-nowrap rounded-md px-1.5 py-px text-xs font-medium ${PILL[r.status]}`}>{STATUS_LABEL[r.status]}</span>
              <span className="ml-auto text-xs tabular-nums text-muted">{r.received_at ?? MISSING}</span>
            </div>
            <p className="mt-1 text-[13px] text-muted">
              {r.country ?? MISSING} · {r.reasonLabel ?? MISSING} · {r.language ?? MISSING} · {r.assignee ?? "미배정"}
            </p>
            {views && (
              <div className="mt-1.5 flex gap-3 text-[13px] font-medium">
                <button type="button" onClick={() => open(r.id, "raw")} className="hover:underline">
                  원본 보기
                </button>
                <button type="button" onClick={() => open(r.id, "related")} className="hover:underline">
                  사건 비교
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

function InfoTab({
  row,
  onAssign,
  onDetail,
  assigning,
  error,
}: {
  row: CaseRow;
  onAssign: () => void;
  onDetail: () => void; // 같은 패널의 상세정보 보기로 — 정리 항목·진행 상태를 거기서 고친다
  assigning: boolean;
  error: string | null;
}) {
  const info: [string, string][] = [
    ["접수번호", row.case_no],
    ["접수일", row.received_at ?? MISSING],
    ["국가", row.country ?? MISSING],
    ["사유", row.reasonLabel ?? MISSING],
    ["언어", row.language ?? MISSING],
    ["상태", STATUS_LABEL[row.status]],
    ["담당자", row.assignee ?? "미배정"],
    ...(row.closed_at ? ([["종결일", row.closed_at]] as [string, string][]) : []),
  ];
  const have = row.cells.filter(Boolean).length;
  const missing = ITEM_LABELS.filter((_, i) => !row.cells[i]);
  return (
    <>
      <h2 className="text-base font-semibold">{row.case_no} 접수 정보</h2>
      <dl className="mt-3.5 text-sm">
        {info.map(([k, v]) => (
          <div key={k} className="flex gap-3 border-t border-[#E8EBF0] py-[7px]">
            <dt className="w-[72px] shrink-0 text-muted">{k}</dt>
            <dd className={v === MISSING ? "text-muted" : ""}>{v}</dd>
          </div>
        ))}
      </dl>
      <h3 className="mb-2 mt-5 text-sm font-semibold">
        정리 상태 <span className="font-normal tabular-nums text-muted">{have}/6</span>
      </h3>
      <div className="grid grid-cols-6 gap-1">
        {ITEM_LABELS.map((label, i) => (
          <div key={label}>
            <div className={`h-2 rounded-sm ${row.cells[i] ? "bg-brand ring-1 ring-inset ring-[#E2B53C]" : "border border-dashed border-[#B8C0CC]"}`} />
            <p className={`mt-1 text-xs ${row.cells[i] ? "text-ink-soft" : "text-[#B3262A]"}`}>{label}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[13px] text-muted">
        {missing.length ? `${missing.join(" · ")} 항목에 해당하는 말이 원문에서 보이지 않습니다.` : "여섯 항목에 해당하는 말이 모두 원문에 있습니다."}
        <span className="block text-xs">낱말을 찾은 결과입니다. 내용이 충분한지는 원문으로 확인하세요.</span>
      </p>
      <div className="mt-3.5 flex flex-wrap gap-2">
        {!row.assigneeId && row.status !== "closed" && (
          <AssignButton
            onAssign={onAssign}
            pending={assigning}
            className="h-8 whitespace-nowrap rounded-lg bg-ink px-3.5 text-[13px] font-medium text-white hover:bg-accent-dark disabled:opacity-60"
          />
        )}
        {/* 사건 화면(/intakes/:id)으로 넘기던 링크는 눌러도 달라지는 것이 없어 보였다 — 같은 패널의 상세정보 보기로 바꾼다 (ADR-049) */}
        <button
          type="button"
          onClick={onDetail}
          className="flex h-8 items-center whitespace-nowrap rounded-lg border border-[#CBD2DC] bg-white px-3.5 text-[13px] font-medium hover:bg-canvas"
        >
          자세히 · 수정
        </button>
      </div>
      {error && <p className="mt-2 text-[13px] text-red-700">{error}</p>}
    </>
  );
}
