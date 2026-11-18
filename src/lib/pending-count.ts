"use client";

import { useSyncExternalStore } from "react";

// 확인 대기(드라이브 새 사건) 건수 — 위쪽 바의 새로고침(SyncStatus)이 세고, 사이드바 "확인 대기" 메뉴가 보여 준다 (ADR-033).
// 화면 사이에 이어지도록 브라우저 메모리에만 둔다(저장하지 않음).
let count = 0;
const listeners = new Set<() => void>();

export function setPendingCount(n: number) {
  if (n === count) return;
  count = n;
  for (const l of listeners) l();
}

export function usePendingCount() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => count,
    () => 0,
  );
}
