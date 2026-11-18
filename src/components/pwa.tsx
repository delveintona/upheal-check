"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

// 앱으로 설치 (PWA, ADR-031) — 서비스 워커 등록 · 로그아웃 때 비우기 · 아이콘 숫자 배지 · 설치 안내.

// 서비스 워커는 배포(production)에서만 켠다. 개발 중에는 저장된 옛 파일이 화면을 가리지 않게 끈다.
// 개발 중에 확인하려면 NEXT_PUBLIC_PWA_DEV=1.
const ENABLED = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_PWA_DEV === "1";

export function PwaRegister() {
  useEffect(() => {
    if (!ENABLED || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      // 등록에 실패해도 앱은 그대로 쓸 수 있다 (설치·오프라인 안내만 빠진다)
    });
  }, []);
  return null;
}

// 로그아웃 직전에 부른다 — 기기에 둔 앱 틀과 아이콘 숫자를 지운다
export function clearDeviceData() {
  navigator.serviceWorker?.controller?.postMessage({ type: "clear" });
  navigator.clearAppBadge?.().catch(() => {});
}

// 로그아웃 폼(signOut)의 제출 버튼 — 보내기 직전에 기기에 둔 것을 지운다
export function LogoutButton({ className, children = "로그아웃" }: { className: string; children?: React.ReactNode }) {
  return (
    <button type="submit" onClick={clearDeviceData} className={className}>
      {children}
    </button>
  );
}

// 설치한 앱 아이콘에 배정된 사건 수를 띄운다 (크롬·엣지). 앱을 열어 둔 동안 바뀐다.
export function AppBadge({ count }: { count: number }) {
  useEffect(() => {
    if (!navigator.setAppBadge) return;
    (count > 0 ? navigator.setAppBadge(count) : navigator.clearAppBadge()).catch(() => {});
  }, [count]);
  return null;
}

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

const standaloneQuery = "(display-mode: standalone)";
function subscribeStandalone(cb: () => void) {
  const m = window.matchMedia(standaloneQuery);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}

// 설정 화면의 "앱으로 설치" — 크롬·엣지는 바로 설치 버튼, 그 밖은 브라우저별 안내
export function InstallApp() {
  const installed = useSyncExternalStore(subscribeStandalone, () => window.matchMedia(standaloneQuery).matches, () => false);
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPrompt);
    };
    const onInstalled = () => setDone(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed || done) return <p className="px-4 py-3 text-ink-soft">이 기기에는 아프로가 앱으로 설치되어 있습니다.</p>;

  return (
    <div className="space-y-3 px-4 py-3">
      <p className="text-ink-soft">
        앱으로 설치하면 바탕화면·작업표시줄, 휴대폰은 홈 화면에 아프로 아이콘이 생기고, 주소창 없는 창으로 열립니다. 아이콘에는 담당 사건
        수가 표시됩니다. 사건 정보는 기기에 저장하지 않습니다.
      </p>
      {prompt && (
        <button
          type="button"
          onClick={async () => {
            await prompt.prompt();
            const { outcome } = await prompt.userChoice;
            if (outcome === "accepted") setDone(true);
            setPrompt(null);
          }}
          className="h-8 rounded-lg bg-ink px-3.5 text-[13px] font-medium text-white hover:bg-accent-dark"
        >
          이 기기에 설치
        </button>
      )}
      <dl className="grid gap-1.5 text-[13px] sm:grid-cols-[150px_minmax(0,1fr)]">
        <dt className="font-medium text-ink">PC 크롬·엣지</dt>
        <dd className="text-ink-soft">주소창 오른쪽의 설치 아이콘, 모니터에 아래 화살표 모양 → 설치</dd>
        <dt className="font-medium text-ink">안드로이드 크롬</dt>
        <dd className="text-ink-soft">오른쪽 위 ⋮ 메뉴 → 홈 화면에 추가 또는 앱 설치</dd>
        <dt className="font-medium text-ink">아이폰·아이패드 사파리</dt>
        <dd className="text-ink-soft">아래 공유 버튼 → 홈 화면에 추가</dd>
      </dl>
    </div>
  );
}
