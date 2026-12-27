"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { setPendingCount } from "@/lib/pending-count";

// 상단 고정 "○시 기준 · 새로고침" (ADR-021).
// 새로고침 = 화면 데이터를 다시 불러오고, 구글 드라이브에 새로 들어온 파일 수를 센다.
// 새 파일은 저장하지 않는다 — "확인 대기"에서 실무자가 확인해야 인테이크가 된다.

type Pending = { configured: boolean; pending: number } | { error: string };

function stamp(d: Date) {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

export function SyncStatus() {
  const router = useRouter();
  const [at, setAt] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [checking, setChecking] = useState(false);
  const [refreshing, startRefresh] = useTransition();

  const check = useCallback(async (fresh = false) => {
    setChecking(true);
    try {
      const res = await fetch(`/api/import/pending${fresh ? "?fresh=1" : ""}`, { cache: "no-store" });
      const data = (await res.json()) as Pending & { error?: string };
      setPending(res.ok ? data : { error: data.error ?? "드라이브를 확인하지 못했습니다" });
      // 건수는 사이드바 "확인 대기" 메뉴에 보인다 (ADR-033)
      setPendingCount(res.ok && "pending" in data ? data.pending : 0);
    } catch {
      setPending({ error: "드라이브를 확인하지 못했습니다" });
    } finally {
      setChecking(false);
      setAt(stamp(new Date()));
    }
  }, []);

  useEffect(() => {
    // 처음 열 때 한 번 — 이후에는 실무자가 누를 때만 (구글 호출을 아끼려고)
    const t = setTimeout(check, 0);
    return () => clearTimeout(t);
  }, [check]);

  const busy = checking || refreshing;

  return (
    <div className="flex shrink-0 items-center gap-2 text-xs text-muted">
      {pending && "error" in pending && (
        <span className="text-red-700" title={pending.error}>
          드라이브 확인 실패
        </span>
      )}
      {/* 좁은 화면에서는 기준 시각을 빼서 찾기 칸·확인 대기·새로고침이 잘리지 않게 (ADR-030) */}
      <span className="hidden whitespace-nowrap sm:inline" aria-live="polite">
        {busy ? "불러오는 중…" : at ? `${at} 기준` : ""}
      </span>
      <button
        type="button"
        onClick={() => {
          // 드라이브 목록을 새로 받은 뒤에 화면을 다시 그린다 — 먼저 그리면 기억해 둔 옛 목록이 보인다
          void check(true).then(() => startRefresh(() => router.refresh()));
        }}
        disabled={busy}
        aria-label="새로고침 — 화면 데이터와 구글 드라이브 새 파일 확인"
        data-tip="새로고침"
        data-tip-align="end"
        className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-white text-ink hover:bg-canvas disabled:opacity-60"
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
          className={busy ? "animate-spin" : ""}
        >
          <path d="M20 11a8 8 0 0 0-14.9-3.9M4 4v4h4" />
          <path d="M4 13a8 8 0 0 0 14.9 3.9M20 20v-4h-4" />
        </svg>
      </button>
    </div>
  );
}
