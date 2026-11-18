// "최근 조회 사건 순" 정렬용 — 이 브라우저에서 상세 화면을 연 순서(인테이크 ID만, 최신이 앞).
// 쿠키에 둔다: 서버에서 정렬할 수 있고 DB 스키마를 바꾸지 않는다 (ADR-016). 원문·이름 등은 담지 않는다.

export const RECENT_VIEWS_COOKIE = "upheal_recent_views";
export const RECENT_VIEWS_MAX = 50;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseRecentViews(raw: string | undefined): string[] {
  if (!raw) return [];
  return decodeURIComponent(raw)
    .split(",")
    .filter((id) => UUID_RE.test(id))
    .slice(0, RECENT_VIEWS_MAX);
}

export function withRecentView(current: string[], id: string): string[] {
  return [id, ...current.filter((v) => v !== id)].slice(0, RECENT_VIEWS_MAX);
}
