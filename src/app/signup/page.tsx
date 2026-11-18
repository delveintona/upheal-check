import { PageLoading } from "@/components/page-loading";
import Link from "next/link";
import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";
import { portalEnabled } from "@/lib/applicant";
import { SignUpForm } from "./signup-form";

export const metadata = { title: "조력 요청 계정 만들기 | 아프로 APRO" };

// 신청자 가입. 포털 스위치(ADR-008)가 꺼져 있으면 폼 대신 "신청을 받지 않습니다"를 보인다 (QA, ADR-035).
// 스위치는 요청마다 DB에서 읽으므로 Suspense 안에서 읽는다. 가입 서버 액션(signUp)과 DB도 따로 막는다.
export default function SignUpPage() {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="flex justify-center px-4 py-12">
        <div className="w-full max-w-sm rounded bg-white p-8 shadow-sm">
          <p className="text-xs font-semibold tracking-widest text-accent">APRO</p>
          <Suspense fallback={<PageLoading className="mt-1" variant="form" label="불러오는 중 / Loading" />}>
            <SignUpBody />
          </Suspense>
        </div>
      </main>
    </div>
  );
}

async function SignUpBody() {
  if (!(await portalEnabled())) {
    return (
      <>
        <h1 className="mt-1 text-lg font-bold text-gray-900">현재 조력 요청 신청을 받지 않습니다</h1>
        <p className="mt-0.5 text-sm text-gray-500">Applications are currently closed.</p>
        <p className="mt-5 text-sm leading-relaxed text-gray-700">
          개인정보를 안전하게 다룰 준비가 끝나면 이곳에서 계정을 만들고 조력을 요청할 수 있습니다. 그전에는 조력 요청
          창구 목록을 확인해 주세요.
          <br />
          <span className="text-gray-500">
            Once we are ready to handle personal information safely, you can create an account here. Until then, please see
            the list of places to ask for legal help.
          </span>
        </p>
        <div className="mt-6 flex flex-col gap-2 border-t border-gray-100 pt-4 text-sm">
          <Link href="/orgs/intake" className="text-accent hover:underline">
            조력 요청 창구 보기 / Where to ask for help
          </Link>
          <Link href="/" className="text-gray-500 hover:underline">
            첫 화면으로 / Home
          </Link>
        </div>
      </>
    );
  }

  return (
    <>
      <h1 className="mt-1 text-lg font-bold text-gray-900">조력 요청 계정 만들기</h1>
      <p className="mb-6 mt-0.5 text-sm text-gray-500">Create an account to request legal help</p>
      <SignUpForm />
      <p className="mt-6 border-t border-gray-100 pt-4 text-center text-xs text-gray-500">
        이미 계정이 있나요? / Have an account?{" "}
        <Link href="/#staff-login" className="text-accent hover:underline">
          로그인 / Sign in
        </Link>
      </p>
    </>
  );
}
