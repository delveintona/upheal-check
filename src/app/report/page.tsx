import Link from "next/link";
import { Suspense } from "react";
import { PageLoading } from "@/components/page-loading";
import { requireStaff } from "@/lib/dal";
import { listIntakes } from "@/lib/intakes";
import { MISSING, REASON_LABEL, SOURCE_LABEL, todayInSeoul } from "@/lib/labels";
import { buildReport, type Row } from "@/lib/report-stats";
import { PrintButton } from "./print-button";

// 보고서·후원 신청용 통계 한 장 (ADR-048) — 인쇄·PDF 저장용. 건수만 세고 사건 내용은 담지 않는다.
// 사이드바 없는 따로 화면이다(인쇄할 때 메뉴가 같이 찍히지 않게). 연도는 ?year=, 소수 국가 묶기는 ?group=0 으로 끈다.
const MIN_GROUP = 3; // 이 건수 미만인 국가는 "기타"로 묶는다

export default function ReportPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={<PageLoading className="mx-auto max-w-[820px] p-8" variant="cards" />}>
      <Report searchParams={searchParams} />
    </Suspense>
  );
}

async function Report({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireStaff();
  const sp = await searchParams;
  const all = await listIntakes({}, { withText: false });
  const today = todayInSeoul();
  const thisYear = Number(today.slice(0, 4));

  const yearParam = Number(Array.isArray(sp.year) ? sp.year[0] : sp.year);
  const year = Number.isInteger(yearParam) && yearParam > 1990 && yearParam < 2100 ? yearParam : thisYear;
  const group = (Array.isArray(sp.group) ? sp.group[0] : sp.group) !== "0";

  const r = buildReport(all, year, { minGroup: group ? MIN_GROUP : 1, reasonLabel: REASON_LABEL, sourceLabel: SOURCE_LABEL });
  const yearChoices = [...new Set([...r.years, thisYear, year])].sort((a, b) => b - a);
  const delta = r.total - r.prevTotal;
  const href = (y: number, g: boolean) => `/report?year=${y}${g ? "" : "&group=0"}`;
  const exact = "[print-color-adjust:exact] [-webkit-print-color-adjust:exact]";

  return (
    <div className="min-h-screen bg-white text-ink print:min-h-0">
      <style>{"@page { size: A4; margin: 14mm; }"}</style>
      <div className="mx-auto max-w-[820px] space-y-7 px-8 py-8 print:max-w-none print:space-y-5 print:p-0">
        {/* 화면에서만 보이는 조작 줄 */}
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-canvas px-4 py-3 text-[13px] print:hidden">
          <Link href="/dashboard" className="text-ink-soft underline underline-offset-2 hover:no-underline">
            ← 대시보드
          </Link>
          <span className="text-muted">연도</span>
          <div className="flex flex-wrap gap-1" role="group" aria-label="연도 고르기">
            {yearChoices.map((y) => (
              <Link
                key={y}
                href={href(y, group)}
                aria-current={y === year ? "page" : undefined}
                className={`rounded-lg px-2.5 py-1 ${y === year ? "bg-ink font-medium text-white" : "bg-white text-ink-soft hover:bg-white/70"}`}
              >
                {y}
              </Link>
            ))}
          </div>
          <Link href={href(year, !group)} className="text-ink-soft underline underline-offset-2 hover:no-underline">
            소수 국가 묶기 {group ? "끄기" : "켜기"}
          </Link>
          <span className="grow" />
          <PrintButton />
        </div>

        <header className="border-b-2 border-ink pb-3">
          {/* 통계는 로그인한 사람의 단체 사건만 센다(RLS) — 머리글도 그 단체 이름으로 (ADR-041) */}
          {user.orgName && <p className="text-xs text-muted">{user.orgName}</p>}
          <h1 className="mt-0.5 text-2xl font-bold">{year}년 난민 접수 통계</h1>
          <p className="mt-1 text-xs text-muted">기준일 {today.replaceAll("-", ".")} · 접수일 기준 · 건수만 집계(개별 사건 정보 없음)</p>
        </header>

        <section aria-label="요약" className="grid grid-cols-2 gap-3 sm:grid-cols-4 print:grid-cols-4">
          <Stat label="접수 건수" value={r.total} unit="건" note={r.prevTotal > 0 || delta !== 0 ? `전년 ${r.prevTotal}건 · ${delta >= 0 ? "+" : "−"}${Math.abs(delta)}` : "전년 자료 없음"} />
          <Stat label="출신 국가" value={r.countryKinds} unit="개국" note={r.countryMissing > 0 ? `국가 미입력 ${r.countryMissing}건 제외` : "모든 건 입력됨"} />
          <Stat label="구금 표시" value={r.detained} unit="건" note="접수 건 중" />
          <Stat label="종결" value={r.closed} unit="건" note={`진행 중 ${r.open}건`} />
        </section>

        <Block title="월별 접수">
          <div className="flex h-36 items-end gap-2">
            {r.months.map((n, i) => {
              const max = Math.max(1, ...r.months);
              return (
                <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                  <span className="text-xs font-medium tabular-nums">{n}</span>
                  <div className={`w-full rounded-t bg-[#FFD461] ${exact}`} style={{ height: `${(n / max) * 100}%`, minHeight: n > 0 ? 3 : 0 }} />
                  <span className="text-xs text-muted">{i + 1}월</span>
                </div>
              );
            })}
          </div>
        </Block>

        <div className="grid gap-7 sm:grid-cols-2 print:grid-cols-2 print:gap-5">
          <Block title="출신 국가별" note={group ? `${MIN_GROUP}건 미만은 기타로 묶음` : undefined}>
            <Bars rows={r.countries} total={r.total} missing={r.countryMissing} exact={exact} />
          </Block>
          <Block title="박해·신청 사유별">
            <Bars rows={r.reasons} total={r.total} missing={r.reasonMissing} exact={exact} />
          </Block>
        </div>

        <div className="grid gap-7 sm:grid-cols-2 print:grid-cols-2 print:gap-5">
          <Block title="접수 경로">
            <Bars rows={r.sources} total={r.total} exact={exact} />
          </Block>
          <Block title="사용 언어">
            <Bars rows={r.languages} total={r.total} exact={exact} />
          </Block>
        </div>

        <Block title="연도별 접수 추이">
          <Bars rows={r.byYear} total={Math.max(1, ...r.byYear.map((b) => b.count))} exact={exact} plain />
        </Block>

        <footer className="space-y-1 border-t border-line pt-3 text-xs leading-5 text-muted">
          <p>· 접수일이 입력된 사건만 연도에 포함됩니다{r.undated > 0 ? ` (접수일 미입력 ${r.undated}건은 제외)` : ""}.</p>
          <p>· 국가·사유는 실무자가 정리한 값입니다. 정리하지 않은 건은 &ldquo;{MISSING}&rdquo;으로 따로 적었습니다.</p>
          <p>· 적은 수의 국가·연도 조합은 사건이 짐작될 수 있으니, 외부에 낼 때는 소수 국가를 묶은 상태로 내세요.</p>
        </footer>
      </div>
    </div>
  );
}

function Stat({ label, value, unit, note }: { label: string; value: number; unit: string; note: string }) {
  return (
    <div className="rounded-xl border border-line px-4 py-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-3xl font-bold tabular-nums">
        {value}
        <span className="ml-1 text-sm font-normal text-ink-soft">{unit}</span>
      </p>
      <p className="mt-1 text-xs text-muted">{note}</p>
    </div>
  );
}

function Block({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="break-inside-avoid">
      <div className="mb-2 flex items-baseline justify-between gap-2 border-b border-line pb-1">
        <h2 className="text-sm font-semibold">{title}</h2>
        {note && <span className="text-xs text-muted">{note}</span>}
      </div>
      {children}
    </section>
  );
}

// 가로 막대 — 줄마다 이름 · 막대 · 건수. total은 100%로 볼 기준(연도 추이는 가장 큰 값)
function Bars({ rows, total, missing = 0, exact, plain }: { rows: Row[]; total: number; missing?: number; exact: string; plain?: boolean }) {
  if (rows.length === 0 && missing === 0) return <p className="text-xs text-muted">해당하는 건이 없습니다.</p>;
  return (
    <ul className="space-y-1.5">
      {rows.map((row) => (
        <li key={row.label} className="grid grid-cols-[6.5rem_minmax(0,1fr)_3.5rem] items-center gap-2 text-[13px]">
          <span className="truncate">{row.label}</span>
          <span className="h-3.5 overflow-hidden rounded bg-canvas">
            <span className={`block h-full rounded bg-ink ${exact}`} style={{ width: `${total ? (row.count / total) * 100 : 0}%` }} />
          </span>
          <span className="text-right tabular-nums">
            {row.count}
            {!plain && total > 0 && <span className="ml-1 text-xs text-muted">{Math.round((row.count / total) * 100)}%</span>}
          </span>
        </li>
      ))}
      {missing > 0 && (
        <li className="grid grid-cols-[6.5rem_minmax(0,1fr)_3.5rem] items-center gap-2 text-[13px] text-muted">
          <span>{MISSING}</span>
          <span />
          <span className="text-right tabular-nums">{missing}</span>
        </li>
      )}
    </ul>
  );
}
