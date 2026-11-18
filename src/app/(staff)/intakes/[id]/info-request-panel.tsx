"use client";

import { useActionState, useState } from "react";
import { ConfirmBox } from "@/components/confirm-box";
import { SelectField } from "@/components/combo-input";
import { INFO_ITEM_LABEL } from "@/lib/labels";
import { INFO_ITEMS, type InfoItem, type InfoRequest } from "@/lib/types";
import { closeInfoRequest, requestInfo, type FormState } from "./actions";
import { submit } from "./edit-forms";
import { FilesNote, type FilesRef } from "./received-files";
import { useAfterSave, useReportDirty } from "./save-state";

const initial: FormState = { ok: false, message: null };

// 지금 디자인(가운데 패널·확인 상자)과 같은 칸·버튼 모양 (ADR-030)
const field = "w-full rounded-lg border border-[#CBD2DC] bg-white px-2.5 text-[13px] text-ink focus:border-ink focus:outline-none";
const badge = "rounded-md px-1.5 py-px text-xs font-medium";

export function InfoRequestForm({
  intakeId,
  fromApplicant,
  defaultItem,
  files,
  scope = "page",
  onSaved,
}: {
  intakeId: string;
  fromApplicant: boolean;
  defaultItem?: InfoItem; // 목록의 불충족 요건을 눌러 열었으면 그 항목을 골라 둔다 (ADR-037)
  files?: FilesRef; // 증빙 서류를 요청하기 전에 받은 파일을 확인하게
  scope?: string;
  onSaved?: () => void;
}) {
  const [state, action, pending] = useActionState(requestInfo.bind(null, intakeId), initial);
  // 기록되면 시각을 남기고 알려 준다 — 가운데 패널이 최신 값을 다시 불러온다
  useAfterSave(state, intakeId, "request", onSaved);

  const [item, setItem] = useState<InfoItem>(defaultItem ?? INFO_ITEMS[0]);
  const [message, setMessage] = useState("");
  // 고를 항목이 바뀌어 들어오면(다른 요건을 누름) 그 항목으로 — 쓰던 내용은 그대로 둔다
  const [presetItem, setPresetItem] = useState(defaultItem);
  if (defaultItem !== presetItem) {
    setPresetItem(defaultItem);
    if (defaultItem) setItem(defaultItem);
  }
  // 기록에 성공하면 내용 칸을 비운다(사건 화면은 폼이 다시 그려지지 않아서)
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state.ok) setMessage("");
  }
  // 저장 안 한 변경 = 내용을 쓰다 만 것. 항목만 고른 것은 세지 않는다
  const dirty = message.trim() !== "";
  useReportDirty(scope, intakeId, "request", dirty);

  return (
    <form onSubmit={(e) => submit(e, action)} className="space-y-3 p-4">
      {/* 한 번에 한 항목씩 요청한다고 보고 고르기 칸 하나로 줄였다 — 남는 자리는 내용 칸에 (ADR-027) */}
      <div>
        <label className="block">
          <span className="mb-1 block text-muted">부족한 항목</span>
          <SelectField
            name="items"
            value={item}
            onChange={(e) => setItem(e.target.value as InfoItem)}
            className="max-w-[260px]"
          >
            {INFO_ITEMS.map((i) => (
              <option key={i} value={i}>
                {INFO_ITEM_LABEL[i].ko}
              </option>
            ))}
          </SelectField>
        </label>
        {item === "documents" && (
          <div className="mt-1.5">
            <FilesNote files={files} />
          </div>
        )}
      </div>
      <label className="block">
        <span className="mb-1 block text-muted">내용</span>
        <textarea
          name="message"
          rows={6}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="예: 위협을 받은 날짜를 알려 주세요"
          className={`${field} min-h-[140px] resize-y py-2 leading-relaxed`}
        />
      </label>
      <p className="text-xs text-muted">
        {fromApplicant
          ? "신청자 화면에 요청이 표시되고, 신청자가 직접 답변할 수 있습니다."
          : "메일·전화 등 다른 경로로 접수된 건입니다. 요청은 기록만 되며, 실제 연락은 기존 방식으로 해 주세요."}
      </p>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="h-8 whitespace-nowrap rounded-lg bg-ink px-3.5 text-[13px] font-medium text-white hover:bg-accent-dark disabled:opacity-60"
        >
          {pending ? "기록 중…" : "보완 요청 기록"}
        </button>
        {state.message && !(state.ok && dirty) && (
          <p role="status" className={state.ok ? "text-green-700" : "text-red-700"}>
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}

export function InfoRequestList({ requests, onSaved }: { requests: InfoRequest[]; onSaved?: () => void }) {
  if (requests.length === 0) return <p className="px-4 py-3 text-muted">보완 요청 이력이 없습니다.</p>;
  return (
    <ol className="divide-y divide-line-soft">
      {requests.map((r) => (
        <li key={r.id} className="space-y-2 px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <RequestState request={r} />
            <span className="text-xs text-muted">
              {formatDate(r.requested_at)} · {r.requested_by?.name || "알 수 없음"}
            </span>
          </div>
          {r.items.length > 0 && (
            <p className="text-ink-soft">{r.items.map((i) => INFO_ITEM_LABEL[i].ko).join(", ")}</p>
          )}
          {r.message && <p className="text-muted">&ldquo;{r.message}&rdquo;</p>}
          {r.response_text && (
            <div className="rounded-lg border border-line bg-canvas/60">
              <p className="border-b border-line px-3 py-1.5 text-xs text-muted">
                신청자 답변 원문 · {formatDate(r.responded_at!)} · 수정 불가
              </p>
              <pre className="whitespace-pre-wrap break-words px-3 py-2 font-sans">{r.response_text}</pre>
            </div>
          )}
          {!r.resolved_at && <CloseRequest id={r.id} onSaved={onSaved} />}
        </li>
      ))}
    </ol>
  );
}

// 보완 완료로 종료 — 되돌릴 수 없어 한 번 더 묻는다 (ADR-029)
function CloseRequest({ id, onSaved }: { id: string; onSaved?: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <button type="button" onClick={() => setAsking(true)} className="text-xs text-muted underline-offset-2 hover:underline">
        보완 완료로 종료
      </button>
    );
  return (
    <form
      action={async () => {
        await closeInfoRequest(id);
        setAsking(false);
        onSaved?.();
      }}
    >
      <ConfirmBox
        message="이 보완 요청을 종료할까요? 종료하면 보완 요청 목록에서 빠지고 다시 열 수 없습니다."
        confirmLabel="종료"
        confirmType="submit"
        onCancel={() => setAsking(false)}
      />
    </form>
  );
}

function RequestState({ request: r }: { request: InfoRequest }) {
  if (r.resolved_at)
    return <span className={`${badge} bg-[#EEF0F4] text-ink-soft`}>종료</span>;
  if (r.response_text)
    return (
      <span className={`${badge} bg-[#E3F1E7] text-[#1F6B3A]`}>답변 도착 · 확인 필요</span>
    );
  return (
    <span className={`${badge} bg-brand-soft text-brand-ink`}>답변 대기</span>
  );
}

function formatDate(iso: string) {
  return new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" }).format(
    new Date(iso),
  );
}
