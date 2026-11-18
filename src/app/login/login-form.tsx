"use client";

import { useActionState, useState } from "react";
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
    <form ref={resetOnHide} action={action} aria-busy={pending} className="space-y-4">
      <label className="block">
        <span className="mb-1 block text-xs text-gray-500">이메일</span>
        <input
          name="email"
          type="email"
          autoComplete="username"
          required
          readOnly={pending}
          className="w-full rounded border border-gray-300 px-3 py-2 focus:border-accent focus:outline-none read-only:bg-gray-50"
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs text-gray-500">비밀번호</span>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          readOnly={pending}
          className="w-full rounded border border-gray-300 px-3 py-2 focus:border-accent focus:outline-none read-only:bg-gray-50"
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
        className="flex w-full items-center justify-center gap-2 rounded bg-accent px-3 py-2 text-sm font-semibold text-white hover:bg-accent-dark disabled:opacity-60"
      >
        {pending && (
          <span
            className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white motion-reduce:animate-none"
            aria-hidden
          />
        )}
        {pending ? "로그인 중…" : "로그인"}
      </button>
      <p role="status" className="sr-only">
        {pending ? "로그인 중…" : ""}
      </p>
    </form>
  );
}
