// 보고서·후원 신청용 통계 — 건수만 센다 (판단·요약 없음). 개별 사건 정보는 결과에 담지 않는다. (ADR-048)
// 연도는 접수일(received_at) 기준. 접수일이 없는 사건은 연도에 넣지 않고 따로 센다.
import type { IntakeListItem } from "./types";

export type Row = { label: string; count: number };

export type Report = {
  year: number;
  years: number[]; // 접수일이 있는 연도, 오래된 순
  total: number;
  prevTotal: number; // 전년 접수 건수
  months: number[]; // 1~12월
  countries: Row[]; // 많은 순. 소수 국가는 묶기를 켜면 "기타" 한 줄
  countryKinds: number; // 국가 수(미입력 제외)
  countryMissing: number;
  reasons: Row[];
  reasonMissing: number;
  sources: Row[];
  languages: Row[];
  detained: number;
  closed: number;
  open: number;
  byYear: Row[]; // 전체 연도 추이
  undated: number; // 접수일 미입력 (연도에 안 들어감)
};

const yearOf = (d: string | null) => (d && /^\d{4}-/.test(d) ? Number(d.slice(0, 4)) : null);

function tally(values: (string | null | undefined)[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const v of values) if (v) m.set(v, (m.get(v) ?? 0) + 1);
  return m;
}

const sorted = (m: Map<string, number>): Row[] =>
  [...m.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "ko"));

// minGroup: 이 건수 미만인 국가는 "기타 (소수 국가)"로 묶는다 — 적은 수의 국가·연도 조합은 외부에 내면 사건이 짐작될 수 있어서 (ADR-041)
export function buildReport(
  all: IntakeListItem[],
  year: number,
  opts: { minGroup: number; reasonLabel: Record<string, string>; sourceLabel: Record<string, string> },
): Report {
  const dated = all.filter((i) => yearOf(i.received_at) !== null);
  const years = [...new Set(dated.map((i) => yearOf(i.received_at)!))].sort((a, b) => a - b);
  const inYear = dated.filter((i) => yearOf(i.received_at) === year);

  const months = Array.from({ length: 12 }, () => 0);
  for (const i of inYear) months[Number(i.received_at!.slice(5, 7)) - 1]++;

  const countryMap = tally(inYear.map((i) => i.tag?.country?.trim() || null));
  const named = sorted(countryMap);
  let countries = named;
  if (opts.minGroup > 1) {
    const big = named.filter((c) => c.count >= opts.minGroup);
    const small = named.filter((c) => c.count < opts.minGroup);
    const rest = small.reduce((n, c) => n + c.count, 0);
    countries = rest > 0 ? [...big, { label: `기타 (소수 국가 ${small.length}곳)`, count: rest }] : big;
  }

  const reasonMap = tally(inYear.map((i) => i.tag?.reason ?? null));
  const reasons = sorted(reasonMap).map((r) => ({ ...r, label: opts.reasonLabel[r.label] ?? r.label }));

  const sources = sorted(tally(inYear.map((i) => i.source))).map((r) => ({ ...r, label: opts.sourceLabel[r.label] ?? r.label }));
  const languages = sorted(tally(inYear.map((i) => i.language?.trim() || null))).slice(0, 6);

  const closed = inYear.filter((i) => i.status === "closed").length;

  return {
    year,
    years,
    total: inYear.length,
    prevTotal: dated.filter((i) => yearOf(i.received_at) === year - 1).length,
    months,
    countries,
    countryKinds: countryMap.size,
    countryMissing: inYear.filter((i) => !i.tag?.country?.trim()).length,
    reasons,
    reasonMissing: inYear.filter((i) => !i.tag?.reason).length,
    sources,
    languages,
    detained: inYear.filter((i) => i.is_detained).length,
    closed,
    open: inYear.length - closed,
    byYear: years.map((y) => ({ label: String(y), count: dated.filter((i) => yearOf(i.received_at) === y).length })),
    undated: all.length - dated.length,
  };
}
