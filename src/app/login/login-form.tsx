"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useActionState, useState } from "react";
import { GoogleButton } from "@/components/google-button";
import { signIn, type SignInState } from "../actions";
import { useLoginOpening } from "./login-transition";

const initial: SignInState = { error: null };

// 로그인이 맞으면 signIn이 redirect로 다음 화면을 정한다. 그때 서버 액션 호출은 NEXT_REDIRECT 오류로 끝나는데
// (Next 문서: redirect는 NEXT_REDIRECT 오류를 던진다), 이것을 "로그인 성공 · 이동 중"으로 보고 안내를 띄운 뒤
// 오류는 그대로 다시 던져 Next가 원래대로 이동을 마치게 한다 (ADR-035).
function redirectTarget(e: unknown): string | null {
  if (typeof e !== "object" || e === null || !("digest" in e) || typeof e.digest !== "string") return null;
  if (!e.digest.startsWith("NEXT_REDIRECT;")) return null;
  return e.digest.split(";").slice(2, -2).join(";") || "/";
}

// 화면이 가려질 때(다른 화면으로 이동, Activity) 입력한 이메일·비밀번호를 비운다 — 숨은 화면에 남지 않게
function resetOnHide(form: HTMLFormElement | null) {
  return () => form?.reset();
}

export function LoginForm() {
  const announceOpening = useLoginOpening();
  const [opening, setOpening] = useState<string | null>(null);
  const [state, action, pending] = useActionState(async (prev: SignInState, formData: FormData) => {
    try {
      return await signIn(prev, formData);
    } catch (e) {
      const to = redirectTarget(e);
      if (to) {
        setOpening(to);
        announceOpening(to);
      }
      throw e;
    }
  }, initial);

  // 로그인 성공 뒤에는 폼 대신 안내만 둔다 (비밀번호 칸도 바로 치운다)
  if (opening) {
    const applicant = opening.startsWith("/apply");
    return (
      <div className="flex items-center gap-3 rounded bg-canvas px-4 py-6 text-sm text-gray-700">
        <span
          className="h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-gray-300 border-t-accent motion-reduce:animate-none"
          aria-hidden
        />
        {applicant ? "신청 화면을 여는 중… / Opening…" : opening.startsWith("/pending") ? "가입 신청 상태를 여는 중…" : "업무 화면을 여는 중…"}
      </div>
    );
  }

  return (
    <div className="space-y-4">
    <form ref={resetOnHide} action={action} aria-busy={pending} className="space-y-4">
      <label className="block">
        <span className="mb-1 block text-xs text-[var(--apro-ink-soft)]">이메일</span>
        <input
          name="email"
          type="email"
          autoComplete="username"
          required
          readOnly={pending}
          className="apro-field read-only:bg-[var(--apro-cream)]"
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs text-[var(--apro-ink-soft)]">비밀번호</span>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          readOnly={pending}
          className="apro-field read-only:bg-[var(--apro-cream)]"
        />
      </label>
      {state.error && (
        <p role="alert" className="text-red-700">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--apro-gold)] px-3 py-2.5 text-sm font-semibold text-[var(--apro-ink)] transition-colors hover:bg-[var(--apro-gold-deep)] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--apro-ink)] disabled:opacity-60"
      >
        {pending && (
          <span
            className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--apro-ink)]/30 border-t-[var(--apro-ink)] motion-reduce:animate-none"
            aria-hidden
          />
        )}
        {pending ? "로그인 중…" : "로그인"}
      </button>
      <p role="status" className="sr-only">
        {pending ? "로그인 중…" : ""}
      </p>
    </form>
    <div className="flex items-center gap-3 text-xs text-gray-400" aria-hidden>
      <span className="h-px flex-1 bg-gray-200" />또는<span className="h-px flex-1 bg-gray-200" />
    </div>
    <GoogleButton />
    <Suspense fallback={null}>
      <GoogleError />
    </Suspense>
    </div>
  );
}

// 구글 로그인이 실패해 돌아왔을 때(/?error=google) 안내 (ADR-064)
function GoogleError() {
  const params = useSearchParams();
  if (params.get("error") !== "google") return null;
  return (
    <p role="alert" className="text-red-700">
      구글 로그인을 끝내지 못했습니다. 다시 시도하거나 이메일로 로그인하세요.
    </p>
  );
}
