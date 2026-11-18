import type { IntakeListItem } from "./types";

// 대시보드 주별 접수 집계 — 목록 데이터를 세기만 한다 (판단·요약 없음).

export type BarDatum = { key: string; label: string; count: number };

// 최근 N주 주별 접수 건수 (월요일 시작, 한국 날짜 기준). 접수일 미입력 건은 따로 센다.
export function countByWeek(intakes: IntakeListItem[], today: string, weeks = 8) {
  const todayDate = parseDate(today);
  const monday = addDays(todayDate, -((todayDate.getUTCDay() + 6) % 7));
  const buckets: BarDatum[] = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const start = addDays(monday, -7 * w);
    const end = addDays(start, 6);
    const from = formatDate(start);
    const to = formatDate(end);
    buckets.push({
      key: from,
      label: `${start.getUTCMonth() + 1}/${start.getUTCDate()}`,
      count: intakes.filter((i) => i.received_at && i.received_at >= from && i.received_at <= to).length,
    });
  }
  const missing = intakes.filter((i) => !i.received_at).length;
  const firstDay = buckets[0].key;
  const older = intakes.filter((i) => i.received_at && i.received_at < firstDay).length;
  return { buckets, missing, older };
}

function parseDate(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function addDays(d: Date, n: number) {
  return new Date(d.getTime() + n * 86_400_000);
}

function formatDate(d: Date) {
  return d.toISOString().slice(0, 10);
}
