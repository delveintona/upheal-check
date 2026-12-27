import Link from "next/link";
import { Suspense } from "react";
import { requireStaff } from "@/lib/dal";
import { shellCounts } from "@/lib/intakes";
import { needsInfoCount } from "@/lib/info-requests";
import { listStaffRequests } from "@/lib/organizations";
import { NavFallback, NavLinks, SettingsFallback, SettingsLink } from "@/components/nav-links";
import { PanelProvider } from "@/components/case-panel";
import { StaffShell } from "@/components/staff-shell";
import { AppBadge, LogoutButton } from "@/components/pwa";
import { TopSearch, TopSearchForm } from "@/components/top-search";
import { TrackListPath } from "@/components/back-link";
import { SyncStatus } from "@/components/sync-status";
import { signOut } from "../actions";

// 시안 셸 (ADR-021·027): 밝은 사이드바(메뉴 · 설정 · 사용자, 숨길 수 있음) + 위쪽 고정 바(사이드바 버튼 · 사건 찾기 · ○시 기준 · 새로고침)
// + 흰 작업 카드. 좁은 화면에서는 사이드바가 위로 올라간다.
export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return (
    <StaffShell
      sidebar={
        <>
          <Link href="/dashboard" className="flex items-center gap-2.5 px-2 pb-4 pt-1">
            <Logo />
            <span className="min-w-0">
              <span className="block text-[15px] font-bold">APRO 아프로</span>
              {/* 로그인한 사람의 소속 단체 (ADR-041) */}
              <span className="block truncate text-xs text-muted">
                <Suspense fallback="…">
                  <OrgName />
                </Suspense>
              </span>
            </span>
          </Link>
          <nav aria-label="주 메뉴">
            <Suspense fallback={<NavFallback />}>
              <NavWithCounts />
            </Suspense>
          </nav>
          <div className="hidden grow md:block" />
          <Suspense fallback={<SettingsFallback />}>
            <SettingsWithRequests />
          </Suspense>
          <div className="mt-2 flex items-center gap-2.5 border-t border-line px-2 pt-3">
            <Suspense fallback={<span className="text-xs text-muted">…</span>}>
              <CurrentUser />
            </Suspense>
          </div>
        </>
      }
      topbar={
        <>
          <Suspense fallback={<TopSearchForm />}>
            <TopSearch />
          </Suspense>
          <Suspense fallback={null}>
            <TrackListPath />
          </Suspense>
          <SyncStatus />
        </>
      }
    >
      {/* 가운데 패널(열어 둔 사건 탭) + 화면 — 모든 관계자 화면 공통 (ADR-022·027) */}
      <PanelProvider>{children}</PanelProvider>
    </StaffShell>
  );
}

function Logo() {
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden className="shrink-0">
      <rect width="30" height="30" rx="8" fill="#FFD461" />
      <path d="M9 22V11l6-3.5 6 3.5v11" fill="none" stroke="#2C4059" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M13 22v-5h4v5" fill="none" stroke="#2C4059" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

// 관리자에게만 가입 승인 대기 수를 보인다 — 실무자에게는 조회하지 않는다 (ADR-065)
async function SettingsWithRequests() {
  const user = await requireStaff();
  const pending = user.isAdmin ? await listStaffRequests().then((r) => r.length).catch(() => 0) : 0;
  return <SettingsLink pending={pending} />;
}

async function OrgName() {
  const user = await requireStaff();
  return user.orgName ?? "소속 단체 없음";
}

async function NavWithCounts() {
  const user = await requireStaff();
  const [{ mine }, needsInfo] = await Promise.all([shellCounts(user.id), needsInfoCount()]);
  return (
    <>
      <NavLinks mineCount={mine} needsInfoCount={needsInfo} />
      {/* 설치한 앱 아이콘에 배정된 사건 수 (ADR-031) */}
      <AppBadge count={mine} />
    </>
  );
}

async function CurrentUser() {
  const user = await requireStaff();
  return (
    <>
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand-ink">
        {user.name.slice(0, 1)}
      </span>
      <div className="min-w-0">
        <p className="truncate text-[13px] font-medium">{user.name}</p>
        <form action={signOut}>
          <LogoutButton className="text-xs text-muted hover:text-ink" />
        </form>
      </div>
    </>
  );
}
