import { todayInSeoul } from "./labels";

// 발생 연도 — 박해가 일어난 해 (intake_tags.occurred_year, shared_cases.occurred_year · ADR-041).
// 월·일까지 적으면 공유 DB에서 사건이 특정되기 쉬워 연도만 받는다. 비워 둘 수 있다.
// DB check는 1950~2100이고, 화면·API는 올해까지만 받는다(앞으로 올 해는 잘못 적은 것).
export const OCCURRED_YEAR_MIN = 1950;

export function occurredYearMax() {
  return Number(todayInSeoul().slice(0, 4));
}

// 빈 값 → null, 범위 안의 정수 → 그 수, 그 밖 → undefined(잘못된 값)
export function parseOccurredYear(v: unknown): number | null | undefined {
  if (v === null || v === undefined) return null;
  if (typeof v === "string" && v.trim() === "") return null;
  const text = typeof v === "number" ? String(v) : typeof v === "string" ? v.trim() : "";
  if (!/^\d{4}$/.test(text)) return undefined;
  const year = Number(text);
  return year >= OCCURRED_YEAR_MIN && year <= occurredYearMax() ? year : undefined;
}

export function occurredYearRule() {
  return `발생 연도는 ${OCCURRED_YEAR_MIN}년부터 ${occurredYearMax()}년 사이의 숫자로 적거나 비워 두세요.`;
}
