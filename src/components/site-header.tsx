import Image from "next/image";
import Link from "next/link";

// 로그인 전 공개 화면 공통 머리글(상단 고정) — 로그인 화면의 크림·금색에 맞췄다 (ADR-068; 예전 구성은 ADR-014·017).
// 실무자용으로 줄였다 (ADR-040): 로고 | 기능 · 함께하는 곳 · About | 로그인.
// 유관기관·활동 소개는 첫 화면의 "함께하는 곳" 섹션으로, 난민 신청자용 창구는 첫 화면 맨 아래 한 줄로 내렸다.
const link =
  "whitespace-nowrap rounded px-3 py-1.5 text-[var(--apro-ink-soft)] outline-none transition-colors hover:bg-white/60 hover:text-[var(--apro-ink)] focus-visible:ring-2 focus-visible:ring-[var(--apro-gold)] aria-[current=page]:font-semibold aria-[current=page]:text-[var(--apro-ink)] aria-[current=page]:shadow-[inset_0_-2px_0_var(--apro-gold)]";

export function SiteHeader({
  current,
}: {
  variant?: "home" | "sub"; // 예전 구분 — 지금은 두 화면의 머리글이 같다
  current?: "about" | "activities";
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--apro-gold)]/25 bg-[var(--apro-bar)] text-[var(--apro-ink)]">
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
            className="ml-2 whitespace-nowrap rounded-lg bg-[var(--apro-gold)] px-3.5 py-1.5 font-semibold text-[var(--apro-ink)] outline-none transition-colors hover:bg-[var(--apro-gold-deep)] hover:text-white focus-visible:ring-2 focus-visible:ring-[var(--apro-ink)]"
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
      <Image src="/brand/logo.png" alt="" width={30} height={30} className="h-[30px] w-[30px] shrink-0" priority />
      <span className="flex items-baseline gap-1.5">
        <span className="text-base font-extrabold tracking-wider text-[var(--apro-ink)]">APRO</span>
        <span className="hidden text-xs text-[var(--apro-ink-soft)] sm:inline">아프로</span>
      </span>
    </Link>
  );
}
