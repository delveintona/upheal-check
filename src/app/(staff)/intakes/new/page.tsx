import Link from "next/link";
import { Suspense } from "react";
import { PageLoading } from "@/components/page-loading";
import { requireStaff } from "@/lib/dal";
import { listCountries } from "@/lib/intakes";
import { WriteForm } from "./write-form";

// 사건 직접 작성 (ADR-066). 로그인·국가 목록은 요청마다 읽으므로 Suspense 안에서 읽는다 —
// 밖에서 읽으면 cacheComponents 빌드가 "/intakes/new" 미리 그리기에서 멈춘다(다른 실무자 화면과 같은 방식).
export default function NewIntakePage() {
  return (
    <div className="space-y-4 p-6">
      <div className="flex items-baseline gap-3">
        <h1 className="text-2xl font-bold text-ink">사건 직접 작성</h1>
        <Link href="/import" className="text-[13px] text-muted underline underline-offset-2 hover:text-ink">
          드라이브에서 가져오기
        </Link>
      </div>
      <Suspense fallback={<PageLoading variant="form" />}>
        <NewIntakeForm />
      </Suspense>
    </div>
  );
}

async function NewIntakeForm() {
  await requireStaff();
  const countries = await listCountries().catch(() => []);
  return <WriteForm countries={countries} />;
}
