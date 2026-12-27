import { PageLoading } from "@/components/page-loading";
import { Suspense } from "react";
import { requireStaff } from "@/lib/dal";
import { closedDates, listIntakes, parseFilters } from "@/lib/intakes";
import { toCaseRows } from "@/lib/case-rows";
import { openRequestCounts } from "@/lib/info-requests";
import { todayInSeoul } from "@/lib/labels";
import { CaseBoard, type BoardInitial, type Scope } from "./case-board";

// 배정된 사건·접수 사건·과거 사건·찾기 결과 공용 서버 화면 (ADR-021).
// 전부 불러와 브라우저에서 걸러 본다 — 관련 사건 패널이 종결 사건까지 함께 비교해야 해서.
// 주소의 ?status=·?country=·?q= 등은 처음 고른 탭·조건으로 쓴다 (대시보드·사이드바 링크).
// 목록에서 탭·조건을 바꾸면 주소도 따라 바뀐다(case-board.tsx) — 새로고침·뒤로 가기·링크 공유 때 그대로 (ADR-030).
// 머리글 정렬은 ?order=received-asc, 요건 표시는 ?show=missing|found (ADR-034).
export function CasePage({
  scope,
  heading,
  searchParams,
}: {
  scope: Scope;
  heading: string;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<PageLoading className="p-6" />}>
      <CasePageContent scope={scope} heading={heading} searchParams={searchParams} />
    </Suspense>
  );
}

async function CasePageContent({
  scope,
  heading,
  searchParams,
}: {
  scope: Scope;
  heading: string;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireStaff();
  const sp = await searchParams;
  const f = parseFilters(sp);
  const one = (k: string) => [sp[k]].flat()[0];
  const [intakes, closed, openCounts] = await Promise.all([listIntakes(), closedDates(), openRequestCounts()]);

  const initial: BoardInitial = {
    tab: one("tab") === "mine" ? "mine" : f.unassigned ? "unassigned" : f.status?.length === 1 ? f.status[0] : undefined,
    country: f.country?.[0],
    reason: f.reason?.[0],
    assignee: one("assignee"),
    q: f.q,
    detained: f.detained,
    // 머리글 정렬·요건 표시 (ADR-034) — 값은 목록(case-board.tsx)이 확인하고 모르는 값은 버린다
    order: one("order"),
    show: one("show"),
  };

  return (
    <CaseBoard
      scope={scope}
      heading={heading}
      rows={toCaseRows(intakes, closed, openCounts)}
      me={{ id: user.id, name: user.name }}
      today={todayInSeoul()}
      initial={initial}
    />
  );
}
