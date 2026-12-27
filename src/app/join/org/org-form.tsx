"use client";

import { useActionState } from "react";
import { requestStaffAccess, type SignInState } from "../../actions";

const initial: SignInState = { error: null };
const input = "w-full rounded border border-gray-300 bg-white px-3 py-2 focus:border-accent focus:outline-none";

export function OrgForm({ orgs, email }: { orgs: { id: string; name: string }[]; email: string | null }) {
  const [state, action, pending] = useActionState(requestStaffAccess, initial);
  return (
    <form action={action} className="space-y-4">
      {email && (
        <p className="text-sm text-gray-700">
          <span className="text-xs text-gray-500">로그인한 계정</span>
          <br />
          {email}
        </p>
      )}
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
        신청하면 고른 단체의 관리자에게 이름과 이메일이 보입니다. 승인 전에는 사건을 볼 수 없습니다.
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
