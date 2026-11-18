"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";

// 사건 상세의 "← 돌아가기" — 들어오기 전에 보던 목록 화면(조건까지)으로 돌아간다 (ADR-030).
// 관계자 화면을 옮겨 다닐 때마다 마지막 목록 주소를 이 브라우저 탭(sessionStorage)에만 적어 둔다.

const KEY = "apro:back";
const LABELS: [string, string][] = [
  ["/mine", "담당 사건"],
  ["/similar", "접수 사건"],
  ["/needs-info", "보완 요청"],
  ["/search", "사건 기록 DB"],
  ["/shared", "공유 DB"],
  ["/find", "찾기 결과"],
  ["/dashboard", "대시보드"],
  ["/import", "확인 대기"],
];

// 레이아웃에 한 번 둔다 — 사건 상세가 아닌 화면의 주소를 기억
export function TrackListPath() {
  const path = usePathname();
  const query = useSearchParams().toString();
  useEffect(() => {
    if (!LABELS.some(([p]) => path.startsWith(p))) return;
    try {
      sessionStorage.setItem(KEY, query ? `${path}?${query}` : path);
    } catch {
      // 저장소를 못 쓰면 기본값(접수 사건)으로 돌아간다
    }
  }, [path, query]);
  return null;
}

function read() {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function BackLink() {
  const saved = useSyncExternalStore(
    () => () => {},
    read,
    () => null,
  );
  const href = saved ?? "/similar";
  const label = LABELS.find(([p]) => href.startsWith(p))?.[1] ?? "접수 사건";
  return (
    <Link href={href} className="text-muted hover:underline">
      ← {label}
    </Link>
  );
}
