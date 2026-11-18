import { Suspense } from "react";
import { PageLoading } from "@/components/page-loading";
import { requireStaff } from "@/lib/dal";
import { listCountries } from "@/lib/intakes";
import { occurredYearMax } from "@/lib/occurred-year";
import { loadSharedBoard } from "@/lib/shared-cases";
import { SharedBoard } from "./shared-board";

// 공유 DB (ADR-041) — 단체끼리 "이런 사건이 있다"만 알리는 표. 국가·발생 연도·사유만 올라가고 사건 내용은 올라가지 않는다.
// 자동으로 올라가지 않는다 — 실무자가 이 화면에서 건마다 등록한다.
export default function SharedPage() {
  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold text-ink">공유 DB</h1>
        <p className="mt-1 text-sm text-muted">
          단체들이 등록한 사건의 국가·발생 연도·사유만 모은 표입니다. 원문과 접수번호는 올라가지 않습니다. 더 알고 싶은 건은 올린
          단체에 정보 공유를 요청합니다.
        </p>
      </div>
      <Suspense fallback={<PageLoading />}>
        <SharedContent />
      </Suspense>
    </div>
  );
}

async function SharedContent() {
  const user = await requireStaff();
  const [data, ownCountries] = await Promise.all([loadSharedBoard(user.orgId), listCountries()]);
  // 국가 칸 제안: 우리 사건의 국가 + 공유 DB에 이미 있는 국가
  const countries = [...new Set([...ownCountries, ...data.cases.map((c) => c.country)])].sort((a, b) => a.localeCompare(b, "ko"));
  return <SharedBoard {...data} countries={countries} isAdmin={user.isAdmin} yearMax={occurredYearMax()} />;
}
