import Link from "next/link";

// 로그인 전 공개 화면 공통 머리글(상단 고정) — 관계자 화면 사이드바와 같은 짙은 남색 (ADR-014·017).
// 실무자용으로 줄였다 (ADR-040): 로고 | 기능 · 함께하는 곳 · About | 로그인.
// 유관기관·활동 소개는 첫 화면의 "함께하는 곳" 섹션으로, 난민 신청자용 창구는 첫 화면 맨 아래 한 줄로 내렸다.
const link =
  "whitespace-nowrap rounded px-3 py-1.5 text-gray-300 outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white/60 aria-[current=page]:font-semibold aria-[current=page]:text-white aria-[current=page]:shadow-[inset_0_-2px_0_var(--color-brand)]";

export function SiteHeader({
  current,
}: {
  variant?: "home" | "sub"; // 예전 구분 — 지금은 두 화면의 머리글이 같다
  current?: "about" | "activities";
}) {
  return (
    <header className="sticky top-0 z-30 bg-side text-gray-300">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 sm:px-8">
        <Logo />
        <nav aria-label="주요 메뉴" className="ml-auto flex items-center text-sm">
          <Link href="/#features" className={`${link} hidden sm:inline-block`}>
            기능
          </Link>
          <Link href="/#partners" aria-current={current === "activities" ? "page" : undefined} className={`${link} hidden sm:inline-block`}>
            함께하는 곳
          </Link>
          <Link href="/about" aria-current={current === "about" ? "page" : undefined} className={link}>
            About
          </Link>
          <Link
            href="/#staff-login"
            className="ml-2 whitespace-nowrap rounded-lg bg-brand px-3.5 py-1.5 font-semibold text-ink outline-none hover:bg-brand-soft focus-visible:ring-2 focus-visible:ring-white/60"
          >
            로그인
          </Link>
        </nav>
      </div>
    </header>
  );
}

function Logo() {
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="아프로 APRO 첫 화면">
      <span className="flex h-7 w-7 items-center justify-center rounded bg-accent text-sm font-extrabold text-white" aria-hidden>
        A
      </span>
      <span className="flex items-baseline gap-1.5">
        <span className="text-base font-extrabold tracking-wider text-white">APRO</span>
        <span className="hidden text-xs text-gray-400 sm:inline">아프로</span>
      </span>
    </Link>
  );
}
