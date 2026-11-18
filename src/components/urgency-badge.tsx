import { detentionHint } from "@/lib/rules";

// 구금 확정(실무자 체크) → 빨강 "구금". 원문에 구금 표현만 있음 → 노랑 테두리 "구금 의심".
export function UrgencyBadge({ isDetained, rawText }: { isDetained: boolean; rawText?: string }) {
  if (isDetained) {
    return (
      <span className="inline-block whitespace-nowrap rounded border border-red-300 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">
        구금
      </span>
    );
  }
  const hint = rawText ? detentionHint(rawText) : null;
  if (!hint) return null;
  return (
    <span
      title={`원문에서 "${hint}" 표현이 발견됨 — 확인 필요`}
      className="inline-block whitespace-nowrap rounded border border-amber-300 px-2 py-0.5 text-xs text-amber-700"
    >
      구금 의심
    </span>
  );
}
