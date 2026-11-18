"use client";

import { startTransition, useActionState, useRef } from "react";
import { requestStaffAccount, type SignUpState } from "../actions";

const initial: SignUpState = { error: null, done: false };
const input = "w-full rounded border border-gray-300 bg-white px-3 py-2 focus:border-accent focus:outline-none";

// 실무자 가입 신청 폼 (ADR-041). 이름은 담당자 칸에 보이는 이름이다.
// 직접 보낸다(onSubmit) — <form action>은 보낸 뒤 칸을 처음 값으로 되돌려, 실패하면 적은 내용이 사라진다.
export function JoinForm({ orgs }: { orgs: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(requestStaffAccount, initial);
  // 비밀번호 확인 — 두 칸이 다르면 보내기 전에 브라우저가 막는다. 서버도 한 번 더 본다
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const checkMatch = () => {
    const confirm = confirmRef.current;
    if (!confirm) return;
    const same = !confirm.value || confirm.value === passwordRef.current?.value;
    confirm.setCustomValidity(same ? "" : "비밀번호가 서로 다릅니다.");
  };

  if (state.done) {
    return (
      <p role="status" className="text-sm leading-relaxed text-gray-700">
        확인 메일을 보냈습니다. 메일의 링크를 누른 뒤 로그인하면 승인 상태를 볼 수 있습니다.
      </p>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-4"
    >
      <label className="block">
        <span className="mb-1 block text-xs text-gray-500">이름</span>
        <input name="name" type="text" autoComplete="name" maxLength={40} required className={input} />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs text-gray-500">이메일</span>
        <input name="email" type="email" autoComplete="email" required className={input} />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs text-gray-500">비밀번호 8자 이상</span>
        <input ref={passwordRef} name="password" type="password" autoComplete="new-password" minLength={8} required onInput={checkMatch} className={input} />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs text-gray-500">비밀번호 확인</span>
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
      <label className="block">
        <span className="mb-1 block text-xs text-gray-500">소속 단체</span>
        <select name="org_id" required defaultValue="" className={input}>
          <option value="" disabled>
            단체를 고르세요
          </option>
          {orgs.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </label>
      <p className="text-xs leading-relaxed text-gray-500">
        신청하면 고른 단체의 관리자에게 이름이 보입니다. 승인 전에는 사건을 볼 수 없습니다.
      </p>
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
        {pending ? "신청 중…" : "가입 신청"}
      </button>
    </form>
  );
}
