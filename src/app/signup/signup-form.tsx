"use client";

import { useActionState, useRef } from "react";
import { signUp, type SignUpState } from "../actions";

const initial: SignUpState = { error: null, done: false };
const input = "w-full rounded border border-gray-300 px-3 py-2 focus:border-accent focus:outline-none";

export function SignUpForm() {
  const [state, action, pending] = useActionState(signUp, initial);
  // 비밀번호 확인 — 두 칸이 다르면 보내기 전에 브라우저가 막는다. 서버(signUp)도 한 번 더 본다
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const checkMatch = () => {
    const confirm = confirmRef.current;
    if (!confirm) return;
    const same = !confirm.value || confirm.value === passwordRef.current?.value;
    confirm.setCustomValidity(same ? "" : "비밀번호가 서로 다릅니다. / The passwords do not match.");
  };

  if (state.done) {
    return (
      <p role="status" className="text-gray-700">
        확인 메일을 보냈습니다. 메일의 링크를 누른 뒤 로그인하세요.
        <br />
        <span className="text-gray-500">We sent a confirmation email. Click the link, then sign in.</span>
      </p>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <label className="block">
        <span className="mb-1 block text-xs text-gray-500">이메일 / Email</span>
        <input name="email" type="email" autoComplete="email" required className={input} />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs text-gray-500">비밀번호 8자 이상 / Password, 8+ characters</span>
        <input ref={passwordRef} name="password" type="password" autoComplete="new-password" minLength={8} required onInput={checkMatch} className={input} />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs text-gray-500">비밀번호 확인 / Confirm password</span>
        <input
          ref={confirmRef}
          name="password_confirm"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          onInput={checkMatch}
          className={input}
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
        className="w-full rounded bg-accent px-3 py-2 text-sm font-semibold text-white hover:bg-accent-dark disabled:opacity-60"
      >
        {pending ? "가입 중…" : "가입 / Sign up"}
      </button>
    </form>
  );
}
