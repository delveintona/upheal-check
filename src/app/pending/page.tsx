import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageLoading } from "@/components/page-loading";
import { SiteHeader } from "@/components/site-header";
import { LogoutButton } from "@/components/pwa";
import { getSessionUser, homeFor } from "@/lib/dal";
import { signOut } from "../actions";

export const metadata = { title: "가입 신청 상태 | 아프로 APRO" };

// 실무자 가입을 신청한 계정이 로그인하면 보는 안내 화면 (ADR-041).
// 승인 대기·거절 계정은 사건 화면에 들어갈 수 없고(DAL), 자료도 읽히지 않는다(RLS). 여기서는 상태와 로그아웃만 보인다.
export default function PendingPage() {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="flex justify-center px-4 py-12">
        <div className="w-full max-w-sm rounded bg-white p-8 shadow-sm">
          <p className="text-xs font-semibold tracking-widest text-accent">APRO</p>
          <Suspense fallback={<PageLoading className="mt-1" variant="form" />}>
            <PendingBody />
          </Suspense>
        </div>
      </main>
    </div>
  );
}

async function PendingBody() {
  const result = await getSessionUser();
  if (!result.ok) redirect(result.reason === "signed_out" ? "/" : "/forbidden");
  const { user } = result;
  // 승인되었거나 신청자 계정이면 제 화면으로 보낸다
  if (user.role !== "pending" && user.role !== "rejected") redirect(homeFor(user.role));

  const rejected = user.role === "rejected";
  return (
    <>
      <h1 className="mt-1 text-lg font-bold text-gray-900">
        {rejected ? "가입 신청이 거절되었습니다" : "승인을 기다리는 중입니다"}
      </h1>
      <dl className="mt-4 divide-y divide-gray-100 border-y border-gray-100 text-sm">
        <Row label="이름" value={user.name} />
        <Row label="이메일" value={user.email ?? "—"} />
        <Row label="신청한 단체" value={user.orgName ?? "—"} />
      </dl>
      <p className="mb-6 mt-4 text-sm leading-relaxed text-gray-600">
        {rejected
          ? "단체 관리자가 이 가입 신청을 거절했습니다. 잘못 처리된 것 같으면 단체 관리자에게 문의하세요."
          : "단체 관리자가 승인하면 사건 화면을 쓸 수 있습니다. 승인된 뒤 다시 로그인하세요. 급하면 단체 관리자에게 알려 주세요."}
      </p>
      <form action={signOut}>
        <LogoutButton className="rounded border border-gray-300 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50" />
      </form>
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-4 py-2">
      <dt className="w-24 shrink-0 text-gray-500">{label}</dt>
      <dd className="min-w-0 break-words text-gray-900">{value}</dd>
    </div>
  );
}
