"use client";

import { usePathname, useSearchParams } from "next/navigation";

// 위쪽 "사건 찾기" — 찾기 결과 화면(/find)에서는 찾은 글자를 그대로 남겨 고쳐 찾기 쉽게 한다 (ADR-030).
// 주소를 읽으므로 레이아웃에서는 Suspense 안에 두고, 기다리는 동안은 빈 칸(TopSearchForm)을 보인다.
export function TopSearch() {
  const path = usePathname();
  const params = useSearchParams();
  const q = path === "/find" ? (params.get("q") ?? "") : "";
  return <TopSearchForm key={q} q={q} />;
}

export function TopSearchForm({ q = "" }: { q?: string }) {
  return (
    <form action="/find" method="get" role="search" className="mx-auto w-full max-w-[548px] min-w-0" data-link-menu="off">
      <label className="flex h-8 items-center gap-2 rounded-lg border border-[#DDE2E9] bg-white px-2.5 text-muted">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <circle cx="11" cy="11" r="7" />
          <path d="M21 21l-4.3-4.3" />
        </svg>
        <span className="sr-only">사건 찾기</span>
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="접수번호·원문으로 사건 찾기"
          className="min-w-0 grow bg-transparent text-[13px] text-ink outline-none"
        />
      </label>
    </form>
  );
}
