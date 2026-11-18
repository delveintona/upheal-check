"use client";

import { useEffect } from "react";
import { RECENT_VIEWS_COOKIE, parseRecentViews, withRecentView } from "@/lib/recent-views";

// 사건 상세를 열 때 "최근 조회" 쿠키 맨 앞에 이 인테이크 ID를 넣는다. 화면에는 아무것도 그리지 않는다.
export function RecordView({ intakeId }: { intakeId: string }) {
  useEffect(() => {
    const raw = document.cookie
      .split("; ")
      .find((c) => c.startsWith(`${RECENT_VIEWS_COOKIE}=`))
      ?.slice(RECENT_VIEWS_COOKIE.length + 1);
    const next = withRecentView(parseRecentViews(raw), intakeId);
    document.cookie = `${RECENT_VIEWS_COOKIE}=${encodeURIComponent(next.join(","))}; path=/; max-age=${60 * 60 * 24 * 90}; samesite=lax`;
  }, [intakeId]);
  return null;
}
