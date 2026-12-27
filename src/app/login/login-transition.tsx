"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from "react";

// 로그인한 뒤 다음 화면이 뜰 때까지의 안내 (ADR-035).
// 로그인이 맞으면 서버가 업무 화면(/dashboard)이나 신청 화면(/apply)으로 보내는데, 그 화면을 다 받기까지 몇 초에서
// 10초쯤 걸리는 동안 주소만 바뀌고 로그인 폼이 그대로 보여 실패한 것처럼 보였다(QA).
// 그동안 첫 화면 전체를 가리고 "업무 화면을 여는 중…"을 띄우며, 첫 화면 내용은 inert로 막아
// 화면 읽기 프로그램이 히어로·로그인 폼을 읽지 않게 한다. 다음 화면이 뜨면 첫 화면은 Next가 숨겨 둔다(Activity, display:none).

const OpeningContext = createContext<(to: string) => void>(() => {});

export function useLoginOpening() {
  return useContext(OpeningContext);
}

const SLOW_MS = 15000; // 이만큼 지나도 그대로면 직접 여는 링크를 보여 준다

export function LoginTransitionShell({ children }: { children: ReactNode }) {
  const [to, setTo] = useState<string | null>(null);
  const [slowFor, setSlowFor] = useState<string | null>(null);
  const slow = to !== null && slowFor === to;

  // 다른 화면으로 넘어가 이 화면이 가려지면(Activity) 안내를 거둔다 — 로그아웃 뒤 첫 화면으로 돌아왔을 때 남아 있지 않게
  useLayoutEffect(
    () => () => {
      setTo(null);
      setSlowFor(null);
    },
    [],
  );

  useEffect(() => {
    if (!to) return;
    const id = window.setTimeout(() => setSlowFor(to), SLOW_MS);
    return () => window.clearTimeout(id);
  }, [to]);

  const applicant = to?.startsWith("/apply") ?? false;
  const waiting = to?.startsWith("/pending") ?? false; // 실무자 가입 신청 후 승인 대기·거절 (ADR-041)

  return (
    <OpeningContext.Provider value={setTo}>
      <div inert={to !== null}>{children}</div>
      {/* 안내 칸은 늘 두고 글만 바꾼다 — 화면 읽기 프로그램이 바뀐 글을 읽는다 */}
      <div
        role="status"
        className={
          to
            ? "fixed inset-0 z-[60] flex items-center justify-center bg-canvas/95 px-4"
            : "sr-only"
        }
      >
        {to && (
          <div className="w-full max-w-xs rounded bg-white p-6 text-center shadow-sm">
            <span
              className="mx-auto block h-8 w-8 animate-spin rounded-full border-[3px] border-gray-200 border-t-accent motion-reduce:animate-none"
              aria-hidden
            />
            <p className="mt-4 font-semibold text-gray-900">
              {applicant ? "신청 화면을 여는 중… / Opening…" : waiting ? "가입 신청 상태를 여는 중…" : "업무 화면을 여는 중…"}
            </p>
            <p className="mt-1 text-sm text-gray-500">
              {applicant ? "로그인했습니다. 잠시 기다려 주세요. / Signed in. Please wait." : "로그인했습니다. 잠시 기다려 주세요."}
            </p>
            {slow && (
              <p className="mt-4 text-sm text-gray-600">
                화면이 열리지 않으면{" "}
                <a href={to} className="font-medium text-accent underline">
                  여기를 누르세요
                </a>
                .
              </p>
            )}
          </div>
        )}
      </div>
    </OpeningContext.Provider>
  );
}
