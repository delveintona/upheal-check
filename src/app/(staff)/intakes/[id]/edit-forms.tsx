"use client";

import { startTransition, useActionState, useId, useRef, useState } from "react";
import { ConfirmBox } from "@/components/confirm-box";
import { ComboInput, FIELD, SelectField } from "@/components/combo-input";
import { OCCURRED_YEAR_MIN } from "@/lib/occurred-year";
import { REASON_LABEL, STATUS_LABEL } from "@/lib/labels";
import { REASONS, STATUSES, type Reason, type StaffOption, type Status } from "@/lib/types";
import { DOCUMENT_LABEL, DOCUMENTS, type DocumentKey } from "@/lib/documents";
import type { Classification } from "@/lib/classify";
import type { Attachment } from "@/lib/intakes";
import { saveTags, saveWorkflow, type FormState } from "./actions";
import { useAfterSave, useReportDirty } from "./save-state";
import { FilesNote, useCaseFiles, type FilesRef } from "./received-files";

const initial: FormState = { ok: false, message: null };

// 칸 값은 상태로 들고 있다 — 불러온 값과 다른지(저장 안 한 변경) 바로 알 수 있게 (ADR-037)
// scope: 같은 사건을 가운데 패널과 사건 화면에 함께 열 수 있어 저장 안 한 변경을 따로 센다 ("panel" | "page")

// <form action={함수}>는 보낸 뒤 React가 폼을 처음 값으로 되돌린다 — 저장에 실패해도 고친 값이 사라지고,
// 상태로 든 고르기 칸은 화면과 값이 어긋난다. 그래서 직접 보내 되돌리기를 하지 않는다 (ADR-037).
export function submit(e: React.FormEvent<HTMLFormElement>, action: (data: FormData) => void) {
  e.preventDefault();
  const data = new FormData(e.currentTarget);
  startTransition(() => action(data));
}

const REASON_OPTIONS = REASONS.map((r) => REASON_LABEL[r]);

export function TagForm({
  intakeId,
  caseNo,
  country,
  reason,
  occurredYear,
  yearMax,
  documents,
  countries,
  suggestion,
  files,
  attachments = [],
  scope = "page",
  onSaved,
}: {
  intakeId: string;
  caseNo: string; // 접수번호 = 드라이브 사건 폴더 이름
  country: string | null;
  reason: Reason | null;
  occurredYear: number | null; // 발생 연도 — 비워 둘 수 있다 (ADR-041)
  yearMax: number; // 올해 — 서버에서 한국 날짜로 정해 넘긴다
  documents: DocumentKey[];
  countries: string[];
  suggestion: Classification;
  files?: FilesRef; // 함께 받은 파일 수와 목록 위치 — 서류를 체크할 때 바로 가 보게
  attachments?: Attachment[]; // 받은 파일 이름 — 서류 체크 칸 옆에 보여 바로 체크하게
  scope?: string;
  onSaved?: () => void;
}) {
  const [state, action, pending] = useActionState(saveTags.bind(null, intakeId), initial);
  // 저장되면 시각을 남기고 알려 준다 — 가운데 패널이 최신 값을 다시 불러온다
  useAfterSave(state, intakeId, "tags", onSaved);

  const [countryValue, setCountryValue] = useState(country ?? "");
  // 사유는 국가 칸과 같은 고르기 칸으로 보이되(ADR-049) 저장 값은 정해진 코드다 — 칸의 글자(reasonText)와 코드(reasonValue)를 따로 둔다.
  // 목록에 없는 글자를 치는 동안에는 코드가 바뀌지 않는다. 칸을 비우면 미입력.
  const [reasonValue, setReasonValue] = useState<string>(reason ?? "");
  const [reasonText, setReasonText] = useState<string>(reason ? REASON_LABEL[reason] : "");
  const changeReason = (text: string) => {
    setReasonText(text);
    const t = text.trim();
    if (t === "") setReasonValue("");
    else {
      const code = REASONS.find((r) => REASON_LABEL[r] === t);
      if (code) setReasonValue(code);
    }
  };
  const [yearValue, setYearValue] = useState(occurredYear === null ? "" : String(occurredYear));
  const [docs, setDocs] = useState<DocumentKey[]>(documents);
  const dirty =
    countryValue.trim() !== (country ?? "") ||
    reasonValue !== (reason ?? "") ||
    yearValue.trim() !== (occurredYear === null ? "" : String(occurredYear)) ||
    docs.length !== documents.length ||
    docs.some((d) => !documents.includes(d));
  useReportDirty(scope, intakeId, "tags", dirty);

  const countryId = useId();
  const reasonId = useId();
  const yearNoteId = useId();
  const docsNoteId = useId();

  // 사건 폴더의 모든 파일 + 가져오면서 기록된 파일(올린 파일 포함)
  const { files: shown, loading: driveLoading } = useCaseFiles(caseNo, attachments);

  // 제안을 칸에 채우기만 한다 — 저장은 실무자가 "정리 항목 저장"을 눌러야 된다.
  function fill() {
    if (suggestion.country) setCountryValue(suggestion.country.value);
    if (suggestion.reason) changeReason(REASON_LABEL[suggestion.reason.value]);
    if (suggestion.documents.length) setDocs((prev) => [...new Set([...prev, ...suggestion.documents.map((d) => d.value)])]);
  }

  return (
    <form onSubmit={(e) => submit(e, action)} className="space-y-3 p-4">
      <SuggestionBox suggestion={suggestion} onFill={fill} />
      <div>
        <label htmlFor={countryId} className="mb-1 block text-muted">
          국가
        </label>
        <ComboInput
          id={countryId}
          name="country"
          value={countryValue}
          onValueChange={setCountryValue}
          options={countries}
          label="국가"
          placeholder="미입력"
        />
      </div>
      <div>
        <label htmlFor={reasonId} className="mb-1 block text-muted">
          사유
        </label>
        {/* 국가 칸과 같은 방식 — 누르면 목록, 글자를 치면 걸러진다. 정해진 사유만 고를 수 있고 비우면 미입력이다 */}
        <ComboInput id={reasonId} value={reasonText} onValueChange={changeReason} options={REASON_OPTIONS} label="사유" placeholder="미입력" strict />
        <input type="hidden" name="reason" value={reasonValue} />
      </div>
      <label className="block">
        <span className="mb-1 block text-muted">발생 연도</span>
        <input
          type="number"
          name="occurred_year"
          inputMode="numeric"
          min={OCCURRED_YEAR_MIN}
          max={yearMax}
          step={1}
          value={yearValue}
          onChange={(e) => setYearValue(e.target.value)}
          placeholder="미입력"
          aria-describedby={yearNoteId}
          className={FIELD}
        />
        <span id={yearNoteId} className="mt-1 block text-xs text-muted">
          박해가 일어난 해를 원문에서 보고 적습니다. 모르면 비워 둡니다.
        </span>
      </label>
      {/* 칸 너비를 재는 기준(@container)은 fieldset 바깥에 둔다 — fieldset 바로 안에 두면 체크 칸이 높이 0으로 그려져 보이지 않았다 */}
      <div className="@container">
      <fieldset aria-describedby={docsNoteId}>
        <legend className="mb-0.5 block text-muted">함께 낸 서류</legend>
        <p id={docsNoteId} className="mb-1.5 text-xs text-muted">
          필수는 아닙니다. 있는 서류만 체크하세요.
        </p>
        {/* 넓으면 왼쪽 체크 칸, 오른쪽 받은 파일 — 파일 이름을 보고 바로 체크한다. 좁으면 위아래로 */}
        <div>
          <div className="grid gap-x-6 gap-y-3 @[400px]:grid-cols-2">
            <div className="space-y-1">
              {DOCUMENTS.map((d) => (
                <label key={d.key} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    name="documents"
                    value={d.key}
                    checked={docs.includes(d.key)}
                    onChange={(e) =>
                      setDocs((prev) => (e.target.checked ? [...prev, d.key] : prev.filter((k) => k !== d.key)))
                    }
                    className="accent-accent"
                  />
                  {d.label}
                </label>
              ))}
            </div>
            {(shown.length > 0 || driveLoading) && (
              // 이름만, 작은 빨간 글씨로 — 보면서 왼쪽을 체크한다
              <ul aria-label="사건 폴더의 파일 이름" className="min-w-0 space-y-0.5 text-xs leading-snug text-red-700">
                {shown.length === 0 && driveLoading ? (
                  <li className="text-muted">드라이브 확인 중</li>
                ) : (
                  shown.map((f, i) => (
                    <li key={`${i}-${f.name}`} className="break-all">
                      {f.name}
                    </li>
                  ))
                )}
              </ul>
            )}
          </div>
        </div>
        {shown.length === 0 && !driveLoading && (
          <div className="mt-1.5">
            <FilesNote files={files} />
          </div>
        )}
      </fieldset>
      </div>
      <Submit pending={pending} label="정리 항목 저장" state={state} dirty={dirty} />
    </form>
  );
}

export function WorkflowForm({
  intakeId,
  status,
  assigneeId,
  isDetained,
  staff,
  me,
  detentionHint,
  scope = "page",
  onSaved,
}: {
  intakeId: string;
  status: Status;
  assigneeId: string | null;
  isDetained: boolean;
  staff: StaffOption[];
  me: { id: string; isAdmin: boolean }; // 지금 로그인한 사람 — 담당자 칸에 고를 수 있는 값을 정한다
  detentionHint: string | null;
  scope?: string;
  onSaved?: () => void;
}) {
  const [state, action, pending] = useActionState(saveWorkflow.bind(null, intakeId), initial);
  // 저장되면 시각을 남기고 알려 준다 — 가운데 패널이 최신 값을 다시 불러온다
  useAfterSave(state, intakeId, "workflow", onSaved);
  // 종결로 바꿀 때만 한 번 더 묻는다 — 과거 사건으로 옮겨진다 (ADR-029)
  const [picked, setPicked] = useState<Status>(status);
  const [assignee, setAssignee] = useState(assigneeId ?? "");
  const [detained, setDetained] = useState(isDetained);
  const [asking, setAsking] = useState(false);
  const dirty = picked !== status || assignee !== (assigneeId ?? "") || detained !== isDetained;
  useReportDirty(scope, intakeId, "workflow", dirty);
  const confirmed = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  // 배정 권한 (ADR-041, DB 트리거 guard_assignment와 같은 규칙 — 실제로 막는 것은 DB다)
  // 관리자: 같은 단체 실무자 누구에게나. 실무자: 미배정 사건을 내가 맡거나 내 배정을 풀기만. 남이 맡은 사건은 바꿀 수 없다.
  const locked = !me.isAdmin && assigneeId !== null && assigneeId !== me.id;
  const assigneeOptions: StaffOption[] = me.isAdmin
    ? [{ id: "", name: "미배정" }, ...staff]
    : assigneeId === me.id
      ? [{ id: me.id, name: "나" }, { id: "", name: "미배정" }]
      : [{ id: "", name: "미배정" }, { id: me.id, name: "나" }];
  const noteId = useId();
  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        if (picked === "closed" && status !== "closed" && !confirmed.current) {
          e.preventDefault();
          setAsking(true);
          return;
        }
        confirmed.current = false;
        submit(e, action);
      }}
      className="space-y-3 p-4"
    >
      <label className="block">
        <span className="mb-1 block text-muted">상태</span>
        <SelectField
          name="status"
          value={picked}
          onChange={(e) => {
            setPicked(e.target.value as Status);
            setAsking(false);
          }}
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </SelectField>
      </label>
      <div>
        <label className="block">
          <span className="mb-1 block text-muted">담당자</span>
          {locked ? (
            // 잠긴 칸은 값을 보내지 않는다(name 없음) — 저장해도 배정은 그대로다
            <SelectField value={assigneeId ?? ""} disabled aria-describedby={noteId} onChange={() => {}}>
              <option value={assigneeId ?? ""}>{staff.find((s) => s.id === assigneeId)?.name ?? "다른 실무자"}</option>
            </SelectField>
          ) : (
            <SelectField name="assignee_id" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              {assigneeOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </SelectField>
          )}
        </label>
        {locked && (
          <p id={noteId} className="mt-1 text-xs text-muted">
            다른 사람의 배정은 관리자만 바꿀 수 있습니다
          </p>
        )}
      </div>
      <div>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            name="is_detained"
            checked={detained}
            onChange={(e) => setDetained(e.target.checked)}
            className="size-4 accent-red-600"
          />
          <span>구금 중</span>
        </label>
        {detentionHint && !isDetained && (
          <p className="mt-1 text-xs text-amber-700">
            원문에서 &ldquo;{detentionHint}&rdquo; 표현이 발견되었습니다. 구금 여부를 확인하세요.
          </p>
        )}
      </div>
      {asking ? (
        <ConfirmBox
          message="종결로 저장할까요? 이 사건은 접수 사건에서 빠지고 사건 기록 DB로 옮겨집니다."
          confirmLabel="종결로 저장"
          onConfirm={() => {
            confirmed.current = true;
            setAsking(false);
            formRef.current?.requestSubmit();
          }}
          onCancel={() => setAsking(false)}
        />
      ) : (
        <Submit pending={pending} label="진행 상태 저장" state={state} dirty={dirty} />
      )}
    </form>
  );
}

function SuggestionBox({ suggestion, onFill }: { suggestion: Classification; onFill: () => void }) {
  const rows = [
    suggestion.country && { label: "국가", value: suggestion.country.value, evidence: suggestion.country.evidence },
    suggestion.reason && {
      label: "사유",
      value: REASON_LABEL[suggestion.reason.value],
      evidence: suggestion.reason.evidence,
    },
    ...suggestion.documents.map((d) => ({ label: "서류", value: DOCUMENT_LABEL[d.value], evidence: d.evidence })),
  ].filter((r): r is { label: string; value: string; evidence: string } => Boolean(r));

  if (rows.length === 0) {
    return <p className="text-xs text-muted">원문에서 찾은 분류 제안이 없습니다. 직접 입력하세요.</p>;
  }
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="font-medium text-amber-900">원문에서 찾은 분류 제안</span>
        <button
          type="button"
          onClick={onFill}
          className="rounded-md border border-amber-300 bg-white px-2 py-0.5 text-amber-900 hover:bg-amber-100"
        >
          칸에 채우기
        </button>
      </div>
      <ul className="space-y-0.5 text-amber-900">
        {rows.map((r, i) => (
          <li key={i}>
            {r.label}: <strong>{r.value}</strong> <span className="text-amber-700">· 원문 &ldquo;{r.evidence}&rdquo;</span>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-amber-700">낱말을 찾은 결과입니다. 원문을 확인한 뒤 저장하세요.</p>
    </div>
  );
}

// 저장 결과 문장 — 성공 문장은 다시 고치기 시작하면 감춘다(블록 제목 옆 "저장하지 않은 변경"과 어긋나지 않게)
export function Submit({ pending, label, state, dirty }: { pending: boolean; label: string; state: FormState; dirty?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <button
        type="submit"
        disabled={pending}
        className="h-8 whitespace-nowrap rounded-lg bg-ink px-3.5 text-[13px] font-medium text-white hover:bg-accent-dark disabled:opacity-60"
      >
        {pending ? "저장 중…" : label}
      </button>
      {state.message && !(state.ok && dirty) && (
        <p role="status" className={state.ok ? "text-green-700" : "text-red-700"}>
          {state.message}
        </p>
      )}
    </div>
  );
}
