"use client";

import { useActionState } from "react";
import { respondAction, type ApplicantFormState } from "./actions";

const initial: ApplicantFormState = { ok: false, message: null };

export function RespondForm({ requestId }: { requestId: string }) {
  const [state, action, pending] = useActionState(respondAction.bind(null, requestId), initial);
  if (state.ok) {
    return (
      <p role="status" className="text-green-700">
        {state.message}
      </p>
    );
  }
  return (
    <form action={action} className="space-y-2">
      <label className="block">
        <span className="mb-1 block text-gray-600">답변 / Your answer</span>
        <textarea
          name="response"
          rows={4}
          required
          className="w-full rounded border border-gray-300 px-2 py-1.5 focus:border-accent focus:outline-none"
        />
      </label>
      <p className="text-xs text-gray-500">
        보낸 답변은 수정할 수 없습니다. 쓰신 그대로 전달됩니다. / Answers cannot be edited after sending. They are
        passed on exactly as written.
      </p>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-dark disabled:opacity-60"
        >
          {pending ? "보내는 중…" : "답변 보내기 / Send answer"}
        </button>
        {state.message && (
          <p role="alert" className="text-red-700">
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
