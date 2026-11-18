"use client";

import { useState } from "react";

// 관계자 화면 틀 — 사이드바 보이기/숨기기를 맡는다 (ADR-027).
// 넓은 화면: 처음엔 보이고 위쪽 버튼으로 숨긴다. 좁은 화면(휴대폰): 처음엔 접혀 있고 "메뉴"로 연다.
// 메뉴를 누르면 좁은 화면에서는 다시 접힌다 (ADR-030). 상태는 메뉴를 옮겨 다녀도 남는다.
export function StaffShell({
  sidebar,
  topbar,
  children,
}: {
  sidebar: React.ReactNode;
  topbar: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const icon = (shown: boolean) => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
      {shown ? <path d="M15 10l-2 2 2 2" /> : <path d="M13 10l2 2-2 2" />}
    </svg>
  );
  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink md:flex-row">
      <aside
        id="staff-sidebar"
        onClick={(e) => {
          if ((e.target as Element).closest("a")) setMobileOpen(false);
        }}
        className={`${mobileOpen ? "flex" : "hidden"} ${open ? "md:flex" : "md:hidden"} shrink-0 flex-col gap-1 border-b border-line px-2.5 pb-3.5 pt-3 md:sticky md:top-0 md:h-screen md:w-[228px] md:border-b-0`}
      >
        {sidebar}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className={`flex h-12 shrink-0 items-center gap-2 px-2 sm:gap-4 md:pr-6 ${open ? "md:pl-0" : "md:pl-2"}`}>
          {/* 좁은 화면 */}
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-controls="staff-sidebar"
            aria-expanded={mobileOpen}
            className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-ink-soft hover:bg-white md:hidden"
          >
            {icon(mobileOpen)}
            {mobileOpen ? "메뉴 닫기" : "메뉴"}
          </button>
          {/* 넓은 화면 */}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-controls="staff-sidebar"
            aria-expanded={open}
            data-tip={open ? "사이드바 숨기기" : "사이드바 보이기"}
            data-tip-align="start"
            className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-soft hover:bg-white md:flex"
          >
            <span className="sr-only">{open ? "사이드바 숨기기" : "사이드바 보이기"}</span>
            {icon(open)}
          </button>
          {topbar}
        </div>
        <div className={`mb-2 min-h-0 flex-1 rounded-2xl border border-[#E5E8EE] bg-white md:mr-2 ${open ? "" : "md:ml-2"}`}>{children}</div>
      </div>
    </div>
  );
}
