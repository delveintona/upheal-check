import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { GoogleButton } from "@/components/google-button";
import { PageLoading } from "@/components/page-loading";
import { SiteHeader } from "@/components/site-header";
import { getSessionUser, homeFor } from "@/lib/dal";
import { listOrganizations } from "@/lib/organizations";
import { JoinForm } from "./join-form";

export const metadata = { title: "실무자 가입 신청 | 아프로 APRO" };

// 실무자 가입 신청 (ADR-041) — 단체를 골라 신청하면 "승인 대기"가 되고, 그 단체 관리자가 승인해야 사건 화면을 쓴다.
// 단체 목록은 요청마다 DB에서 읽으므로 Suspense 안에서 읽는다(이름만, 로그인 전에도 읽힌다).
export default function JoinPage() {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="flex justify-center px-4 py-12">
        <div className="w-full max-w-sm rounded bg-white p-8 shadow-sm">
          <p className="text-xs font-semibold tracking-widest text-accent">APRO</p>
          <h1 className="mt-1 text-lg font-bold text-gray-900">실무자 가입 신청</h1>
          <p className="mb-6 mt-0.5 text-sm text-gray-500">소속 단체의 관리자가 승인하면 사건 화면을 쓸 수 있습니다.</p>
          <Suspense fallback={<PageLoading variant="form" />}>
            <JoinBody />
          </Suspense>
          <p className="mt-6 border-t border-gray-100 pt-4 text-center text-xs text-gray-500">
            이미 계정이 있나요?{" "}
            <Link href="/#staff-login" className="text-accent hover:underline">
              로그인
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}

async function JoinBody() {
  // 이미 로그인한 사람은 제 화면으로 (실무자 → 배정된 사건, 승인 대기 → 안내 화면)
  const session = await getSessionUser();
  if (session.ok) redirect(homeFor(session.user.role));

  const orgs = await listOrganizations();
  if (orgs.length === 0) {
    return <p className="text-sm text-gray-700">가입을 신청할 수 있는 단체가 아직 없습니다. 관리자에게 문의하세요.</p>;
  }
  return (
    <>
      {/* 구글로 신청: 로그인한 뒤 단체를 고른다 (ADR-064) */}
      <GoogleButton label="구글로 신청" intent="staff" />
      <div className="my-4 flex items-center gap-3 text-xs text-gray-400" aria-hidden>
        <span className="h-px flex-1 bg-gray-200" />또는 이메일로<span className="h-px flex-1 bg-gray-200" />
      </div>
      <JoinForm orgs={orgs} />
    </>
  );
}
