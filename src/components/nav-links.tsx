"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { usePendingCount } from "@/lib/pending-count";

// 사이드바 주 메뉴 (시안, ADR-021). 대시보드는 두 번째 (ADR-027), 보완 요청 목록 추가 (ADR-029),
// 확인 대기는 위쪽 바 배지에서 메뉴로 옮김 — 드라이브 새 사건 수를 노란 배지로 (ADR-033). 선택된 메뉴는 연한 노란 바탕.

const iconProps = {
  width: 16,
  height: 16,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

const ICONS: Record<string, ReactNode> = {
  "/mine": (
    <svg {...iconProps}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
    </svg>
  ),
  "/import": (
    <svg {...iconProps}>
      <path d="M12 3v11M8 10l4 4 4-4" />
      <path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" />
    </svg>
  ),
  "/similar": (
    <svg {...iconProps}>
      <path d="M4 13l2-8h12l2 8" />
      <path d="M4 13v6h16v-6h-5a3 3 0 0 1-6 0z" />
    </svg>
  ),
  "/needs-info": (
    <svg {...iconProps}>
      <path d="M4 5h16v11H9l-5 4z" />
      <path d="M12 8v3M12 13.5v.01" />
    </svg>
  ),
  "/search": (
    <svg {...iconProps}>
      <path d="M3 7h18v13H3z" />
      <path d="M3 7l2-3h14l2 3M10 11h4" />
    </svg>
  ),
  "/shared": (
    <svg {...iconProps}>
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="18" cy="6" r="2.5" />
      <circle cx="18" cy="18" r="2.5" />
      <path d="M8.2 10.9l7.6-3.8M8.2 13.1l7.6 3.8" />
    </svg>
  ),
  "/dashboard": (
    <svg {...iconProps}>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </svg>
  ),
  "/settings": (
    <svg {...iconProps}>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" />
    </svg>
  ),
};

export const NAV = [
  { href: "/dashboard", label: "대시보드" },
  { href: "/mine", label: "담당 사건" },
  { href: "/import", label: "확인 대기" },
  { href: "/similar", label: "접수 사건" },
  { href: "/needs-info", label: "보완 요청" },
  { href: "/search", label: "사건 기록 DB" },
  { href: "/shared", label: "공유 DB" }, // 단체끼리 나누는 표 (ADR-041)
] as const;

const item = "flex h-[34px] items-center gap-2.5 rounded-lg px-2.5 text-sm";
const on = "bg-brand-soft font-medium text-ink";
const off = "text-ink-soft hover:bg-white/70";

function isActive(path: string | null, href: string) {
  return !!path && path.startsWith(href);
}

export function NavLinks({ mineCount, needsInfoCount }: { mineCount?: number; needsInfoCount?: number }) {
  const path = usePathname();
  const pending = usePendingCount();
  return (
    <ul className="flex flex-col gap-0.5">
      {NAV.map((n) => {
        const active = isActive(path, n.href);
        return (
          <li key={n.href}>
            <Link href={n.href} aria-current={active ? "page" : undefined} className={`${item} ${active ? on : off}`}>
              {ICONS[n.href]}
              {n.label}
              {n.href === "/mine" && mineCount !== undefined && (
                <span className="ml-auto text-xs tabular-nums text-ink-soft">{mineCount}</span>
              )}
              {n.href === "/needs-info" && !!needsInfoCount && (
                <span className="ml-auto text-xs tabular-nums text-ink-soft">{needsInfoCount}</span>
              )}
              {n.href === "/import" && pending > 0 && (
                <span className="ml-auto rounded-md bg-brand-soft px-1.5 text-xs font-semibold tabular-nums text-brand-ink" aria-label={`새 사건 ${pending}건`}>
                  {pending}
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function SettingsLink({ pending = 0 }: { pending?: number }) {
  const active = isActive(usePathname(), "/settings");
  return (
    <Link href="/settings" aria-current={active ? "page" : undefined} className={`${item} ${active ? on : off}`}>
      {ICONS["/settings"]}
      설정
      {/* 관리자에게만: 승인을 기다리는 가입 신청 수 (ADR-065) */}
      {pending > 0 && (
        <span className="ml-auto rounded-full bg-danger px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white" title={`가입 승인 대기 ${pending}건`}>
          <span className="sr-only">가입 승인 대기 </span>
          {pending}
        </span>
      )}
    </Link>
  );
}

// Suspense 대기용 — 주소를 읽지 않는다(선택 표시 없음). usePathname은 Suspense 안에서만 써야 한다.
export function NavFallback() {
  return (
    <ul className="flex flex-col gap-0.5">
      {NAV.map((n) => (
        <li key={n.href}>
          <Link href={n.href} className={`${item} ${off}`}>
            {ICONS[n.href]}
            {n.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function SettingsFallback() {
  return (
    <Link href="/settings" className={`${item} ${off}`}>
      {ICONS["/settings"]}
      설정
    </Link>
  );
}
