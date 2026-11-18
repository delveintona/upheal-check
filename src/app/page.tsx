import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { BannerCarousel } from "@/components/banner-carousel";
import { SiteHeader } from "@/components/site-header";
import { ACTIVITY_POSTS, bannerPosts } from "@/lib/activities";
import { portalEnabled } from "@/lib/applicant";
import { ORG_CATEGORIES } from "@/lib/orgs";
import { LoginForm } from "./login/login-form";
import { LoginTransitionShell } from "./login/login-transition";

// 로그인 전 첫 화면이자 로그인 화면(/login도 이 화면). 로그인한 사용자는 proxy가 업무 화면으로 보낸다
// (같은 화면을 /welcome에서 항상 볼 수 있다).
// 실무자용 서비스 소개로 다시 짰다 (ADR-040): 무엇을 하는 서비스인지 + 실무자 로그인 → 핵심 기능 3가지
// → "함께하는 곳"(유관기관·활동 소개를 한 섹션으로) → 맨 아래 신청자 안내 한 줄.
// 실제 인테이크는 로그인 전에 한 건도 보여 주지 않는다.
export default function Home() {
  const posts = bannerPosts(ACTIVITY_POSTS);
  return (
    <LoginTransitionShell>
      <div className="min-h-screen bg-canvas">
        <SiteHeader variant="home" />

        <section className="border-b border-gray-200 bg-white">
          <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-10 sm:px-8 sm:py-14 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <div>
              <p className="text-sm font-medium text-gray-500">난민 법률지원 실무자를 위한 인테이크 대시보드</p>
              {/* 한국어가 낱말 중간에서 끊기지 않게 break-keep (좁은 화면에서 "요청/을"처럼 끊기던 것) */}
              <h1 className="mt-3 text-balance break-keep text-[26px] font-bold leading-snug text-gray-900 sm:text-4xl sm:leading-snug">
                흩어져 들어오는 조력 요청을 <br className="hidden sm:block" />한 화면에 모으고 분류합니다
              </h1>
              <p className="mt-4 max-w-xl break-keep text-base leading-relaxed text-gray-600">
                메일·폼·서류로 들어온 요청을 같은 항목으로 정리해, 검토를 기다리는 시간을 줄입니다. 반복되는 정리는 아프로가
                맡고 판단은 실무자가 합니다.
              </p>
              <ul className="mt-5 flex flex-wrap gap-2 text-[13px] text-gray-700">
                {PRINCIPLES.map((p) => (
                  <li key={p} className="rounded-md bg-canvas px-2.5 py-1">
                    {p}
                  </li>
                ))}
              </ul>
            </div>
            <StaffLogin />
          </div>
        </section>

        <main>
          <section id="features" aria-labelledby="features-title" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-10 sm:px-8">
            <h2 id="features-title" className="text-lg font-bold text-gray-900">
              핵심 기능
            </h2>
            <ul className="mt-4 grid gap-4 sm:grid-cols-3">
              {FEATURES.map((f) => (
                <li key={f.title} className="rounded-xl border border-gray-200 bg-white p-5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-soft text-brand-ink" aria-hidden>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d={f.icon} />
                    </svg>
                  </span>
                  <h3 className="mt-3 font-semibold text-gray-900">{f.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-gray-600">{f.body}</p>
                </li>
              ))}
            </ul>
          </section>

          {/* 부수 기능(유관기관·활동 소개)은 머리글에서 내려 이 섹션 하나로 모은다 (ADR-040) */}
          <section id="partners" aria-labelledby="partners-title" className="mx-auto max-w-6xl scroll-mt-20 px-4 pb-12 sm:px-8">
            <div className="rounded-xl border border-dashed border-gray-300 p-5">
              <h2 id="partners-title" className="text-sm font-semibold text-gray-700">
                함께하는 곳
              </h2>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {ORG_CATEGORIES.filter((c) => c.slug !== "intake").map((c) => (
                  <li key={c.slug}>
                    <PartnerLink href={`/orgs/${c.slug}`} title={c.title} tagline={c.tagline} image={c.image} />
                  </li>
                ))}
                <li>
                  <PartnerLink href="/activities" title="활동 소개" tagline="회원 단체가 공유한 활동 소식" />
                </li>
              </ul>
              {posts.length > 0 && (
                <div className="mt-4">
                  <BannerCarousel posts={posts} />
                </div>
              )}
            </div>
          </section>
        </main>

        <footer className="border-t border-gray-200 bg-white">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-5 text-xs text-gray-500 sm:px-8">
            <p>아프로 APRO · 카카오 테크 포 임팩트 · 고려대학교 세종캠퍼스 Upheal팀</p>
            {/* 조력 요청·인테이크 폼은 난민 신청자용이라 머리글에서 빼고 여기 한 줄만 둔다 (ADR-040) */}
            <p>
              조력을 요청하려는 분은{" "}
              <Link href="/orgs/intake" className="font-medium text-accent hover:underline">
                조력 요청 창구 / For applicants →
              </Link>
            </p>
          </div>
        </footer>
      </div>
    </LoginTransitionShell>
  );
}

const PRINCIPLES = ["원문은 한 글자도 바꾸지 않음", "외부 AI 없음", "판단은 사람이"];

const FEATURES = [
  {
    title: "모으기",
    body: "구글 드라이브의 사건 폴더와 올린 파일을 한곳으로 모읍니다. 스캔본과 사진은 브라우저 안에서 글자로 읽습니다.",
    icon: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  },
  {
    title: "정리하기",
    body: "원문의 낱말로 국가·사유·서류를 제안하고, 언제·어디서·누가·무엇을·왜·서류 여섯 요건이 원문에 있는지 보여 줍니다.",
    icon: "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2",
  },
  {
    title: "한눈에 보기",
    body: "접수·미배정·구금 사건 현황을 대시보드로 보고, 같은 국가·사유의 사건을 나란히 비교합니다.",
    icon: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  },
];

function PartnerLink({ href, title, tagline, image }: { href: string; title: string; tagline: string; image?: string }) {
  return (
    <Link href={href} className="flex h-full items-center gap-3 rounded-lg bg-white p-3 ring-1 ring-gray-200 transition hover:ring-gray-400">
      {image ? (
        <Image src={image} alt="" width={72} height={48} className="h-12 w-[72px] shrink-0 rounded object-cover" unoptimized />
      ) : (
        <span className="flex h-12 w-[72px] shrink-0 items-center justify-center rounded bg-canvas text-gray-500" aria-hidden>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 5h16v11H9l-5 4zM8 9h8M8 12h5" />
          </svg>
        </span>
      )}
      <span className="min-w-0">
        <span className="block text-sm font-medium text-gray-900">{title}</span>
        <span className="block text-xs text-gray-500">{tagline}</span>
      </span>
    </Link>
  );
}

// 실무자 로그인 — 신청자도 같은 폼으로 로그인하지만, 이 화면의 대상은 실무자다 (ADR-040).
// 신청자 안내는 포털이 열려 있을 때만 작게 보인다.
function StaffLogin() {
  return (
    <section id="staff-login" aria-labelledby="login-title" className="scroll-mt-20 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
      <h2 id="login-title" className="text-lg font-bold text-gray-900">
        실무자 로그인
      </h2>
      <p className="mb-5 mt-0.5 text-sm text-gray-500">로그인하면 담당 사건으로 이동합니다.</p>
      <LoginForm />
      <div className="mt-5 space-y-1.5 border-t border-gray-100 pt-4 text-xs leading-relaxed text-gray-500">
        {/* 단체를 골라 신청하면 그 단체 관리자가 승인한다 (ADR-041) */}
        <p>
          계정이 없으면{" "}
          <Link href="/join" className="font-medium text-accent hover:underline">
            실무자 가입 신청
          </Link>
          을 하세요. 단체 관리자가 승인하면 쓸 수 있습니다.
        </p>
        <Suspense fallback={null}>
          <ApplicantNote />
        </Suspense>
      </div>
    </section>
  );
}

// 신청자 포털이 열려 있을 때만 신청자 로그인·가입 안내를 보인다 (요청마다 DB 스위치를 읽는다, ADR-008)
async function ApplicantNote() {
  if (!(await portalEnabled())) return null;
  return (
    <p>
      조력 요청 신청자도 여기서 로그인합니다. / Applicants for legal help sign in here.{" "}
      <Link href="/signup" className="font-medium text-accent hover:underline">
        계정 만들기 / Create an account
      </Link>
    </p>
  );
}
