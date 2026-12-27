import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageLoading } from "@/components/page-loading";
import { SiteHeader } from "@/components/site-header";
import { getSessionUser, homeFor } from "@/lib/dal";
import { listOrganizations } from "@/lib/organizations";
import { OrgForm } from "./org-form";

export const metadata = { title: "소속 단체 고르기 | 아프로 APRO" };

// 구글로 로그인한 신청자가 실무자 가입을 이어서 신청하는 화면 (ADR-064).
// 단체를 고르면 '승인 대기'가 되고, 그 단체 관리자가 승인하기 전에는 아무 자료도 볼 수 없다.
export default function JoinOrgPage() {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="flex justify-center px-4 py-12">
        <div className="w-full max-w-sm rounded bg-white p-8 shadow-sm">
          <p className="text-xs font-semibold tracking-widest text-accent">APRO</p>
          <h1 className="mt-1 text-lg font-bold text-gray-900">소속 단체 고르기</h1>
          <p className="mb-6 mt-0.5 text-sm text-gray-500">소속 단체의 관리자가 승인하면 사건 화면을 쓸 수 있습니다.</p>
          <Suspense fallback={<PageLoading variant="form" />}>
            <OrgBody />
          </Suspense>
        </div>
      </main>
    </div>
  );
}

async function OrgBody() {
  const result = await getSessionUser();
  if (!result.ok) redirect(result.reason === "signed_out" ? "/" : "/forbidden");
  // 신청자 계정만 단체를 고른다. 실무자·승인 대기·거절은 제 화면으로
  if (result.user.role !== "applicant") redirect(homeFor(result.user.role));

  const orgs = await listOrganizations();
  if (orgs.length === 0) {
    return <p className="text-sm text-gray-700">가입을 신청할 수 있는 단체가 아직 없습니다. 관리자에게 문의하세요.</p>;
  }
  return <OrgForm orgs={orgs} email={result.user.email} />;
}
