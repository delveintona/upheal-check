import { PanelAutoFold } from "@/components/case-panel";
import { PageLoading } from "@/components/page-loading";
import Link from "next/link";
import { Suspense } from "react";
import { MyCasesButton } from "./my-cases-button";
import { requireStaff } from "@/lib/dal";
import { countByStatus, listIntakes } from "@/lib/intakes";
import { listOpenInfoRequests } from "@/lib/info-requests";
import { nearestDeadline, SOON_DAYS } from "@/lib/procedure";
import { DeadlineList, type DeadlineItem } from "./deadline-list";
import { MISSING, REASON_LABEL, STATUS_LABEL, todayInSeoul } from "@/lib/labels";
import { countByWeek } from "@/lib/dashboard-stats";
import { REASONS, type IntakeListItem, type Status } from "@/lib/types";

// 대시보드 (시안 4, ADR-021) — 목록 데이터를 세기만 한다. 판단·요약 없음.
// 화면은 카드 면 + 곡선·게이지·도넛으로 보이게 다듬었다 (ADR-044). 차트는 SVG로 직접 그린다(새 의존성 없음).
export default function DashboardPage() {
  return (
    <>
      {/* 대시보드는 넓게 본다 — 우측 패널은 접어 두고 오른쪽 가장자리의 "패널 펼치기"로 연다 (ADR-045·050) */}
      <PanelAutoFold />
      <Suspense fallback={<PageLoading className="p-6" variant="cards" />}>
        <DashboardContent />
      </Suspense>
    </>
  );
}

const OPEN_STAGES: Status[] = ["new", "reviewing", "needs_info", "in_progress"];
const STAGE_COLOR: Record<Status, string> = {
  new: "#FFD461",
  reviewing: "#9AA8BA",
  needs_info: "#EF7B3E",
  in_progress: "#2C4059",
  closed: "#DDE2E9",
};

function daysBetween(from: string, to: string) {
  const d = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  return Math.round((d(to) - d(from)) / 86400000);
}

const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);

async function DashboardContent() {
  const user = await requireStaff();
  // 서로 기다리지 않게 함께 부른다. 대시보드는 원문을 쓰지 않으므로 빼고 받는다
  const [all, openReqs] = await Promise.all([listIntakes({}, { withText: false }), listOpenInfoRequests()]);
  const today = todayInSeoul();
  const open = all.filter((i) => i.status !== "closed");
  const counts = countByStatus(all);

  const monthStart = `${today.slice(0, 7)}-01`;
  const thisMonth = all.filter((i) => i.received_at && i.received_at >= monthStart && i.received_at <= today).length;

  const unassigned = open.filter((i) => !i.assignee);
  const mine = open
    .filter((i) => i.assignee_id === user.id)
    .sort((a, b) => Number(b.is_detained) - Number(a.is_detained) || (a.received_at ?? "9999").localeCompare(b.received_at ?? "9999"));
  const oldestWait = unassigned
    .map((i) => (i.received_at ? daysBetween(i.received_at, today) : null))
    .filter((d): d is number => d !== null)
    .reduce((a, b) => Math.max(a, b), -1);
  const detained = open.filter((i) => i.is_detained);
  const detainedUnassigned = detained.filter((i) => !i.assignee);

  // 기한 — 입력된 최초 결과 통지일·체류 만료일에서 날수만 센다 (ADR-051)
  const withDue = open
    .map((i) => ({ i, d: nearestDeadline(i.tag, today) }))
    .filter((x): x is { i: (typeof open)[number]; d: NonNullable<typeof x.d> } => x.d !== null)
    .sort((a, b) => a.d.left - b.d.left);
  const dueSoon = withDue.filter((x) => x.d.left <= SOON_DAYS);
  const overdue = withDue.filter((x) => x.d.left < 0).length;
  const noDates = open.length - withDue.length;
  const dueItems: DeadlineItem[] = dueSoon.slice(0, 5).map(({ i, d }) => ({
    id: i.id,
    caseNo: i.case_no,
    kind: d.kind,
    dueOn: d.dueOn,
    left: d.left,
    assignee: i.assignee?.name ?? null,
    detained: i.is_detained,
  }));

  // 보완 요청 — 열린 요청과 신청자가 답한 건
  const answered = openReqs.filter((r) => r.responded_at).length;
  const longestWait = openReqs.reduce((m, r) => Math.max(m, r.waiting_days), 0);
  const requestCases = new Set(openReqs.map((r) => r.intake_id)).size;

  const weekly = countByWeek(all, today);
  const weeksTotal = weekly.buckets.reduce((n, b) => n + b.count, 0);

  // 게이지 두 개 — 건수 비율일 뿐 사건 내용의 판단이 아니다
  const assignedPct = pct(open.length - unassigned.length, open.length);
  const filledPct = pct(open.filter((i) => i.tag?.country && i.tag?.reason).length, open.length);

  return (
    <div className="min-h-full bg-panel">
      <div className="mx-auto max-w-[1280px] space-y-4 p-6">
        <header className="flex flex-wrap items-end justify-between gap-4 pb-1">
          <div>
            <p className="text-[13px] tabular-nums text-muted">{today.replaceAll("-", ".")} 기준</p>
            <h1 className="text-2xl font-bold leading-8">대시보드</h1>
            <p className="mt-1 text-sm text-muted">
              남은 사건 {open.length}건 · 이번 달 {thisMonth}건 접수 · 미배정 {unassigned.length}건
              {detainedUnassigned.length > 0 && ` 중 구금 표시 ${detainedUnassigned.map((i) => i.case_no).join(", ")}`}
            </p>
          </div>
          {/* 내가 맡은 종결 전 사건을 우측 패널의 사건 탭으로 연다 — 구금 표시 먼저, 그다음 오래 기다린 순 */}
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/intakes/new" className="flex h-9 items-center whitespace-nowrap rounded-lg border border-line-strong bg-white px-3.5 text-[13px] font-medium hover:bg-canvas">
              사건 직접 작성
            </Link>
            <MyCasesButton total={mine.length} />
          </div>
        </header>

        {/* 먼저 처리할 일 — 기한 · 보완 요청 · 미배정 · 구금 (설문 3/3명이 원한 것, ADR-051) */}
        <section aria-label="먼저 처리할 일" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Kpi
            label="기한이 가까운 사건"
            value={dueSoon.length}
            chip={
              overdue > 0 ? (
                <Chip tone="alert">지난 {overdue}건</Chip>
              ) : dueSoon.length > 0 ? (
                <Chip tone="warn">{SOON_DAYS}일 이내</Chip>
              ) : (
                <Chip tone="ok">임박한 기한 없음</Chip>
              )
            }
            note={noDates > 0 ? `기한 날짜 미입력 ${noDates}건` : "모든 남은 사건에 기한이 있습니다"}
            alert={overdue > 0}
          />
          <Kpi
            label="보완 요청 · 미완료"
            value={requestCases}
            chip={
              answered > 0 ? (
                <Chip tone="warn">답변 {answered}건 확인</Chip>
              ) : (
                <Chip tone="plain">{openReqs.length > 0 ? `가장 오래 ${longestWait}일` : "열린 요청 없음"}</Chip>
              )
            }
            note={`요청 ${openReqs.length}건 · 상태가 보완 요청인 사건 ${counts.needs_info}건`}
            href="/needs-info"
          />
          <Kpi
            label="미배정"
            value={unassigned.length}
            chip={
              oldestWait >= 7 ? (
                <Chip tone="warn">{oldestWait}일째 대기</Chip>
              ) : oldestWait >= 0 ? (
                <Chip tone="plain">{oldestWait === 0 ? "오늘 접수" : `${oldestWait}일째`}</Chip>
              ) : (
                <Chip tone="ok">기다리는 사건 없음</Chip>
              )
            }
            note="가장 오래 기다린 사건 기준"
            href="/similar?unassigned=1"
          />
          <Kpi
            label="구금 표시"
            value={detained.length}
            chip={detainedUnassigned.length ? <Chip tone="alert">{detainedUnassigned.length}건 미배정</Chip> : <Chip tone="ok">모두 배정됨</Chip>}
            note="원문에서 찾은 표현 기준"
            href="/similar?detained=1"
            alert={detainedUnassigned.length > 0}
          />
        </section>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Card title="먼저 볼 사건" note={`기한 ${SOON_DAYS}일 이내 · 지난 사건 포함`}>
            {dueItems.length > 0 ? (
              <>
                <DeadlineList items={dueItems} />
                {dueSoon.length > dueItems.length && <p className="mt-2 text-[13px] text-muted">외 {dueSoon.length - dueItems.length}건 · 접수 사건 목록에서 볼 수 있습니다</p>}
              </>
            ) : (
              <p className="py-6 text-sm text-muted">
                {withDue.length === 0
                  ? "기한이 계산된 사건이 없습니다. 사건 상세정보의 절차 정보에 최초 결과 통지일이나 체류 만료일을 입력하면 여기에 나타납니다."
                  : `${SOON_DAYS}일 안에 기한이 오는 사건이 없습니다. 가장 가까운 기한은 ${withDue[0].i.case_no}의 ${withDue[0].d.dueOn}입니다.`}
              </p>
            )}
          </Card>

          <Card title="진행 현황" note={`종결 전 ${open.length}건`}>
            <div className="grid grid-cols-2 gap-2">
              <Gauge value={assignedPct} label="배정률" caption={`${open.length - unassigned.length} / ${open.length}건 배정`} color="#2C4059" track="#E8ECF2" />
              <Gauge value={filledPct} label="국가·사유 입력" caption="둘 다 입력된 사건 비율" color="#E0A92E" track="#FFF0C2" />
            </div>
          </Card>
        </div>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Card title="처리 단계" note="종결 전">
            <Donut
              total={open.length}
              parts={OPEN_STAGES.map((s) => ({ key: s, label: STATUS_LABEL[s], n: counts[s], color: STAGE_COLOR[s], href: `/similar?status=${s}` }))}
            />
            <p className="mt-3 border-t border-line-soft pt-3 text-[13px] text-muted">
              <Link href="/search" className="hover:underline">
                종결 · 사건 기록 DB
              </Link>
              <span className="float-right tabular-nums">{counts.closed}건</span>
            </p>
          </Card>
          <Card title="국가별" note="종결 전">
            <Bars data={tally(open, (i) => i.tag?.country ?? null)} hrefOf={(k) => `/similar?country=${encodeURIComponent(k ?? "__missing__")}`} />
          </Card>
          <Card title="사유별" note="종결 전">
            <Bars data={tally(open, (i) => i.tag?.reason ?? null, (k) => REASON_LABEL[k as (typeof REASONS)[number]])} hrefOf={(k) => (k ? `/similar?reason=${k}` : null)} />
          </Card>
          <Card title="담당자별" note="종결 전">
            <People open={open} />
          </Card>
        </div>

        {/* 접수 추이와 보고서용 통계는 매일 보는 숫자가 아니라서 맨 아래에 둔다 (ADR-048·051) */}
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Card title="주별 접수" note="최근 8주 · 월요일 시작">
            <AreaChart buckets={weekly.buckets} />
            <p className="mt-3 text-[13px] text-muted">
              8주 합계 {weeksTotal}건
              {weekly.older ? ` · 그 이전 ${weekly.older}건` : ""}
              {weekly.missing ? ` · 접수일 미입력 ${weekly.missing}건` : ""}
            </p>
          </Card>
          <Card title="보고서·후원 신청용 통계">
            <p className="text-[13px] leading-5 text-muted">연도별 접수·국가·사유·접수 경로를 한 장으로 모아 인쇄하거나 PDF로 저장합니다. 건수만 집계하며 사건 내용은 담기지 않습니다.</p>
            <Link href="/report" className="mt-4 inline-flex h-9 items-center whitespace-nowrap rounded-lg border border-line-strong bg-white px-4 text-[13px] font-medium text-ink hover:bg-canvas">
              통계 한 장 열기
            </Link>
          </Card>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------ 카드·숫자

const surface = "rounded-2xl border border-line/80 bg-white shadow-[0_1px_2px_rgba(44,64,89,0.05)]";

function Kpi({
  label,
  value,
  chip,
  note,
  href,
  alert,
}: {
  label: string;
  value: number;
  chip: React.ReactNode;
  note: string;
  href?: string;
  alert?: boolean;
}) {
  const body = (
    <>
      <p className="text-[13px] font-medium text-muted">{label}</p>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-2 gap-y-2">
        <p className={`whitespace-nowrap text-[40px] font-semibold leading-none tracking-tight tabular-nums ${alert ? "text-danger" : ""}`}>
          {value}
          <span className="ml-1 text-base font-normal tracking-normal text-muted">건</span>
        </p>
        <span className="shrink-0 sm:mb-1">{chip}</span>
      </div>
      <p className="mt-3 text-xs text-muted">{note}</p>
    </>
  );
  const cls = `block p-5 ${surface}`;
  return href ? (
    <Link href={href} className={`${cls} transition-shadow hover:shadow-[0_4px_14px_rgba(44,64,89,0.10)]`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

const CHIP_TONE = {
  plain: "bg-line-soft text-ink-soft",
  ok: "bg-ok-soft text-ok",
  warn: "bg-[#FFF0C2] text-brand-ink",
  alert: "bg-danger-soft text-danger",
} as const;

function Chip({ tone, children }: { tone: keyof typeof CHIP_TONE; children: React.ReactNode }) {
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${CHIP_TONE[tone]}`}>{children}</span>;
}

function Card({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className={`p-5 ${surface}`}>
      <header className="mb-4 flex items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {note && <span className="text-xs text-muted">{note}</span>}
      </header>
      {children}
    </section>
  );
}

// ------------------------------------------------------------ 차트 (SVG)

type Bucket = { key: string; label: string; count: number };

function AreaChart({ buckets }: { buckets: Bucket[] }) {
  const max = Math.max(4, ...buckets.map((b) => b.count));
  const top = Math.ceil(max / 4) * 4; // 눈금이 정수로 떨어지게
  const n = buckets.length;
  const X0 = 5;
  const X1 = 95;
  const pts: [number, number][] = buckets.map((b, i) => [X0 + (n > 1 ? (i / (n - 1)) * (X1 - X0) : 0), 92 - (b.count / top) * 80]);
  // 주 사이의 값을 지어내지 않게 직선으로 잇는다 (곡선은 없는 값을 그린다)
  const line = pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x},${y}`).join(" ");
  const area = `${line} L${pts[n - 1][0]},100 L${pts[0][0]},100 Z`;
  const label = `최근 8주 주별 접수: ${buckets.map((b) => `${b.label} ${b.count}건`).join(", ")}`;

  return (
    <div role="img" aria-label={label}>
      <div className="relative ml-7 h-48">
        {/* 세로 눈금 숫자 */}
        {[0, 1, 2, 3, 4].map((g) => (
          <span
            key={g}
            className="absolute -left-7 w-5 -translate-y-1/2 text-right text-xs tabular-nums text-muted"
            style={{ top: `${92 - g * 20}%` }}
            aria-hidden
          >
            {(top / 4) * g}
          </span>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
          {[0, 1, 2, 3, 4].map((g) => (
            <line key={g} x1="0" x2="100" y1={92 - g * 20} y2={92 - g * 20} stroke="#E8ECF2" strokeWidth="1" strokeDasharray={g === 0 ? undefined : "3 4"} vectorEffect="non-scaling-stroke" />
          ))}
          <path d={area} fill="#FFD461" fillOpacity="0.14" />
          <path d={line} fill="none" stroke="#2C4059" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {/* 점은 HTML — SVG를 늘려도 찌그러지지 않게 */}
        {buckets.map((b, i) => {
          const last = i === n - 1;
          return (
            <span
              key={b.key}
              className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white ${last ? "h-3.5 w-3.5 bg-brand ring-2 ring-ink" : "h-2.5 w-2.5 bg-ink"}`}
              style={{ left: `${pts[i][0]}%`, top: `${pts[i][1]}%` }}
              title={`${b.label} ${b.count}건`}
              aria-hidden
            />
          );
        })}
        {buckets.map((b, i) => (
          <span
            key={`${b.key}-n`}
            className={`absolute -translate-x-1/2 text-xs font-semibold tabular-nums ${i === n - 1 ? "text-ink" : "text-muted"}`}
            style={{ left: `${pts[i][0]}%`, top: `calc(${pts[i][1]}% - 24px)` }}
            aria-hidden
          >
            {b.count}
          </span>
        ))}
      </div>
      <div className="relative ml-7 mt-2 h-4" aria-hidden>
        {buckets.map((b, i) => (
          <span key={b.key} className="absolute -translate-x-1/2 whitespace-nowrap text-xs tabular-nums text-muted" style={{ left: `${pts[i][0]}%` }}>
            {b.label}
          </span>
        ))}
      </div>
    </div>
  );
}

// 반원 게이지 — 건수 비율만 보여 준다
function Gauge({ value, label, caption, color, track }: { value: number; label: string; caption: string; color: string; track: string }) {
  return (
    <div className="flex flex-col items-center rounded-xl bg-panel px-2 pb-3 pt-4" role="img" aria-label={`${label} ${value}% — ${caption}`}>
      <div className="relative w-full max-w-[150px]">
        <svg viewBox="0 0 100 56" className="w-full" aria-hidden>
          <path d="M10,50 A40,40 0 0 1 90,50" fill="none" stroke={track} strokeWidth="9" strokeLinecap="round" pathLength="100" />
          {value > 0 && (
            <path d="M10,50 A40,40 0 0 1 90,50" fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" pathLength="100" strokeDasharray={`${value} 100`} />
          )}
        </svg>
        <p className="absolute inset-x-0 bottom-0 text-center text-[26px] font-semibold leading-none tabular-nums">
          {value}
          <span className="text-sm font-normal text-muted">%</span>
        </p>
      </div>
      <p className="mt-2 text-[13px] font-medium">{label}</p>
      <p className="mt-0.5 text-center text-xs leading-4 text-muted">{caption}</p>
    </div>
  );
}

type Part = { key: string; label: string; n: number; color: string; href: string };

function Donut({ parts, total }: { parts: Part[]; total: number }) {
  let acc = 0;
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative h-32 w-32">
        <svg viewBox="0 0 42 42" className="h-full w-full -rotate-90" role="img" aria-label={`처리 단계: ${parts.map((p) => `${p.label} ${p.n}건`).join(", ")}`}>
          <circle cx="21" cy="21" r="15.9155" fill="none" stroke="#EEF0F4" strokeWidth="5" />
          {total > 0 &&
            parts.map((p) => {
              const len = (p.n / total) * 100;
              const el = (
                <circle
                  key={p.key}
                  cx="21"
                  cy="21"
                  r="15.9155"
                  fill="none"
                  stroke={p.color}
                  strokeWidth="5"
                  strokeDasharray={`${Math.max(len - (len > 0 && len < 100 ? 0.8 : 0), 0)} ${100 - len + (len > 0 && len < 100 ? 0.8 : 0)}`}
                  strokeDashoffset={-acc}
                />
              );
              acc += len;
              return el;
            })}
        </svg>
        <p className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[26px] font-semibold leading-none tabular-nums">{total}</span>
          <span className="mt-1 text-xs text-muted">건</span>
        </p>
      </div>
      <ul className="w-full space-y-1.5 text-sm">
        {parts.map((p) => (
          <li key={p.key}>
            <Link href={p.href} className="flex items-center gap-2 rounded-md px-1 py-0.5 hover:bg-panel">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: p.color }} aria-hidden />
              <span className="min-w-0 flex-1 truncate">{p.label}</span>
              <span className="tabular-nums">{p.n}</span>
              <span className="w-9 text-right text-xs tabular-nums text-muted">{pct(p.n, total)}%</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ------------------------------------------------------------ 막대·담당자

type Datum = { key: string | null; label: string; n: number };

function tally(items: IntakeListItem[], keyOf: (i: IntakeListItem) => string | null, labelOf: (key: string) => string = (k) => k): Datum[] {
  const m = new Map<string | null, number>();
  for (const i of items) m.set(keyOf(i), (m.get(keyOf(i)) ?? 0) + 1);
  return [...m.entries()]
    .map(([key, n]) => ({ key, label: key === null ? MISSING : labelOf(key), n }))
    .sort((a, b) => Number(a.key === null) - Number(b.key === null) || b.n - a.n || a.label.localeCompare(b.label, "ko"));
}

function Bars({ data, hrefOf }: { data: Datum[]; hrefOf: (key: string | null) => string | null }) {
  if (data.length === 0) return <p className="text-[13px] text-muted">종결 전 사건이 없습니다.</p>;
  const max = Math.max(...data.map((d) => d.n));
  return (
    <ul className="space-y-3">
      {data.map((d) => {
        const href = hrefOf(d.key);
        const label = <span className={d.key === null ? "text-muted" : ""}>{d.label}</span>;
        return (
          <li key={d.key ?? "__missing__"}>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              {href ? (
                <Link href={href} className="min-w-0 truncate hover:underline">
                  {label}
                </Link>
              ) : (
                label
              )}
              <span className="font-semibold tabular-nums">{d.n}</span>
            </div>
            <div className="mt-1.5 h-2 rounded-full bg-line-soft">
              <div
                className={`h-full rounded-full ${d.key === null ? "bg-[#C9D2DE]" : "bg-gradient-to-r from-[#7C93B2] to-ink"}`}
                style={{ width: `${(d.n / max) * 100}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function People({ open }: { open: IntakeListItem[] }) {
  const m = new Map<string, { n: number; info: number }>();
  for (const i of open) {
    const name = i.assignee?.name ?? "미배정";
    const v = m.get(name) ?? { n: 0, info: 0 };
    v.n += 1;
    if (i.status === "needs_info") v.info += 1;
    m.set(name, v);
  }
  const rows = [...m.entries()].sort((a, b) => Number(a[0] === "미배정") - Number(b[0] === "미배정") || b[1].n - a[1].n);
  if (rows.length === 0) return <p className="text-[13px] text-muted">종결 전 사건이 없습니다.</p>;
  const infoTotal = open.filter((i) => i.status === "needs_info").length;
  return (
    <div>
      <ul className="space-y-3">
        {rows.map(([name, v]) => {
          const none = name === "미배정";
          return (
            <li key={name} className="flex items-center gap-3">
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold ${none ? "border border-dashed border-[#C9D2DE] text-muted" : "bg-brand-soft text-brand-ink"}`}
                aria-hidden
              >
                {none ? "—" : name.slice(0, 1)}
              </span>
              <span className={`min-w-0 flex-1 truncate text-sm ${none ? "text-muted" : ""}`}>{name}</span>
              <span className="text-right text-sm tabular-nums">
                <span className="font-semibold">{v.n}</span>
                <span className="text-muted">건</span>
                {v.info > 0 && <span className="ml-1.5 rounded-full bg-[#FFE9DC] px-1.5 py-px text-xs font-semibold text-[#A8501F]">보완 {v.info}</span>}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 flex justify-between border-t border-line-soft pt-3 text-[13px] text-muted">
        <span>합계</span>
        <span className="tabular-nums">
          {open.length}건 · 보완 요청 {infoTotal}건
        </span>
      </p>
    </div>
  );
}
