"use client";

import { startTransition, useActionState, useId, useRef, useState, useTransition } from "react";
import { FIELD } from "@/components/combo-input";
import { ConfirmBox } from "@/components/confirm-box";
import { driveFolderIdOf } from "@/lib/drive-folder";
import type { StaffRequest } from "@/lib/organizations";
import { decideRequest, saveDriveFolder, type AdminState } from "./actions";

// 설정 화면의 관리자용 칸 (ADR-041). 관리자가 아니면 서버가 이 칸을 그리지 않고, 동작도 DB 함수가 다시 막는다.

const btn = "h-8 whitespace-nowrap rounded-lg border border-line-strong bg-white px-3.5 text-[13px] font-medium hover:bg-canvas disabled:opacity-60";
const primary = "h-8 whitespace-nowrap rounded-lg bg-ink px-3.5 text-[13px] font-medium text-white hover:bg-accent-dark disabled:opacity-60";

// 가입 신청 — 우리 단체로 신청한 승인 대기 계정. 승인하면 단체의 사건을 모두 보게 되므로 한 번 더 묻는다.
export function StaffRequestList({ requests, orgName }: { requests: StaffRequest[]; orgName: string }) {
  const [asking, setAsking] = useState<{ id: string; approve: boolean } | null>(null);
  const [result, setResult] = useState<AdminState | null>(null);
  const [pending, start] = useTransition();

  const decide = (id: string, approve: boolean) => {
    setAsking(null);
    start(async () => setResult(await decideRequest(id, approve)));
  };

  return (
    <>
      {requests.length === 0 ? (
        <p className="px-4 py-3 text-muted">기다리는 가입 신청이 없습니다.</p>
      ) : (
        <ul className="divide-y divide-line-soft">
          {requests.map((r) => (
            <li key={r.id} className="space-y-2 px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <span className="min-w-0 grow">
                  <span className="font-medium">{r.name}</span>
                  <span className="ml-2 text-xs text-muted">{r.requested_on} 신청</span>
                </span>
                {asking?.id !== r.id && (
                  <span className="flex gap-2">
                    <button type="button" disabled={pending} onClick={() => setAsking({ id: r.id, approve: true })} className={primary}>
                      승인
                    </button>
                    <button type="button" disabled={pending} onClick={() => setAsking({ id: r.id, approve: false })} className={btn}>
                      거절
                    </button>
                  </span>
                )}
              </div>
              {asking?.id === r.id && (
                <ConfirmBox
                  message={
                    asking.approve
                      ? `${r.name} 님을 ${orgName}의 실무자로 승인할까요? 승인하면 이 단체의 사건을 모두 볼 수 있습니다.`
                      : `${r.name} 님의 가입 신청을 거절할까요? 거절하면 이 화면에서 되돌릴 수 없습니다.`
                  }
                  confirmLabel={asking.approve ? "승인" : "거절"}
                  onConfirm={() => decide(r.id, asking.approve)}
                  onCancel={() => setAsking(null)}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="px-4 py-3 text-xs text-muted">
        이름과 신청 날짜만 보입니다. 모르는 이름이면 본인에게 확인한 뒤 승인하세요.
      </p>
      {(pending || result?.message) && (
        <p role="status" className={`px-4 py-2.5 ${pending ? "text-muted" : result?.ok ? "text-green-700" : "text-red-700"}`}>
          {pending ? "처리 중…" : result?.message}
        </p>
      )}
    </>
  );
}

// 구글 드라이브 폴더 연결 — 폴더 ID만 저장한다(구글 키는 이 앱에 넣지 않는다). 비우고 저장하면 연결을 끊는다.
export function DriveFolderForm({ folderId }: { folderId: string | null }) {
  const [state, action, pending] = useActionState(saveDriveFolder, { ok: false, message: null });
  const [value, setValue] = useState(folderId ?? "");
  const [asking, setAsking] = useState(false); // 연결 끊기는 한 번 더 묻는다
  const confirmed = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const noteId = useId();
  // 주소를 붙여 넣었어도 폴더 ID가 같으면 바뀐 것이 아니다
  const dirty = driveFolderIdOf(value) !== (folderId ?? "");

  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        e.preventDefault();
        if (!value.trim() && folderId && !confirmed.current) {
          setAsking(true);
          return;
        }
        confirmed.current = false;
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-2 px-4 py-3"
    >
      <label className="block">
        <span className="mb-1 block text-muted">폴더 주소 또는 폴더 ID</span>
        <input
          name="folder"
          type="text"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setAsking(false);
          }}
          placeholder="구글 드라이브에서 폴더를 연 주소를 붙여 넣으세요"
          aria-describedby={noteId}
          className={FIELD}
        />
      </label>
      <p id={noteId} className="text-xs text-muted">
        이 폴더를 우리 단체의 서비스 계정에 보기 권한으로 공유해야 읽힙니다. 칸을 비우고 저장하면 연결을 끊습니다.
      </p>
      {asking ? (
        <ConfirmBox
          message="드라이브 폴더 연결을 끊을까요? 확인 대기에 드라이브의 새 사건이 보이지 않게 됩니다. 이미 가져온 사건은 그대로입니다."
          confirmLabel="연결 끊기"
          onConfirm={() => {
            confirmed.current = true;
            setAsking(false);
            formRef.current?.requestSubmit();
          }}
          onCancel={() => setAsking(false)}
        />
      ) : (
        <div className="flex items-center gap-3">
          <button type="submit" disabled={pending || !dirty} className={primary}>
            {pending ? "저장 중…" : "폴더 저장"}
          </button>
          {state.message && !(state.ok && dirty) && (
            <p role="status" className={state.ok ? "text-green-700" : "text-red-700"}>
              {state.message}
            </p>
          )}
        </div>
      )}
    </form>
  );
}
