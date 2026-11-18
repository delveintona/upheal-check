import Link from "next/link";
import { Suspense } from "react";
import { requireApplicant } from "@/lib/dal";
import { signOut } from "../actions";
import { LogoutButton } from "@/components/pwa";

// 신청자 화면 — 관계자 메뉴 없이 단순하게. 한국어·영어를 함께 표기한다.
export default function ApplicantLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="bg-side text-gray-300">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
          <Link href="/apply" className="flex items-baseline gap-3">
            <span className="text-sm font-extrabold tracking-wider text-white">APRO</span>
            <span className="text-sm font-bold text-white">조력 요청 / Legal help request</span>
          </Link>
          <Suspense fallback={null}>
            <CurrentApplicant />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6">{children}</main>
    </div>
  );
}

async function CurrentApplicant() {
  const user = await requireApplicant();
  return (
    <div className="flex items-center gap-3 text-sm text-gray-400">
      <span className="hidden sm:inline">{user.email}</span>
      <form action={signOut}>
        <LogoutButton className="text-gray-300 hover:text-white">로그아웃 / Sign out</LogoutButton>
      </form>
    </div>
  );
}
