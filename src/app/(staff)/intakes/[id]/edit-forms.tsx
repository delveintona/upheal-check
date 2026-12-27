"use client";

import { startTransition, useActionState, useId, useRef, useState } from "react";
import { ConfirmBox } from "@/components/confirm-box";
import { ComboInput, FIELD, SelectField } from "@/components/combo-input";
import { OCCURRED_YEAR_MIN } from "@/lib/occurred-year";
import { REASON_LABEL, STATUS_LABEL, todayInSeoul } from "@/lib/labels";
import { STAGES, STAGE_LABEL, deadlineText, nearestDeadline, type Stage } from "@/lib/procedure";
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
  procedureStage = null,
  decisionNotifiedOn = null,
  residenceStatus = null,
  residenceExpiresOn = null,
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
  procedureStage?: Stage | null; // 어필 설문 반영 칸 4개 (ADR-051)
  decisionNotifiedOn?: string | null;
  residenceStatus?: string | null;
  residenceExpiresOn?: string | null;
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
  const [stage, setStage] = useState<string>(procedureStage ?? "");
  const [noticeOn, setNoticeOn] = useState(decisionNotifiedOn ?? "");
  const [resStatus, setResStatus] = useState(residenceStatus ?? "");
  const [resExpires, setResExpires] = useState(residenceExpiresOn ?? "");
  const [docs, setDocs] = useState<DocumentKey[]>(documents);
  // 입력한 날짜에서 계산한 기한 — 날짜를 더하고 빼기만 한다
  const due = nearestDeadline(
    { procedure_stage: (stage || null) as Stage | null, decision_notified_on: noticeOn || null, residence_expires_on: resExpires || null },
    todayInSeoul(),
  );
  const dirty =
    stage !== (procedureStage ?? "") ||
    noticeOn !== (decisionNotifiedOn ?? "") ||
    resStatus.trim() !== (residenceStatus ?? "") ||
    resExpires !== (residenceExpiresOn ?? "") ||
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

  const lab = "mb-1 block text-[13px] text-muted";
  const head = "mb-2 text-[13px] font-semibold text-ink";

  return (
    <form onSubmit={(e) => submit(e, action)} className="@container space-y-4 p-4">
      <SuggestionBox suggestion={suggestion} onFill={fill} />

      {/* 절차 정보 — 어필이 맡는 이의신청 이후 단계에서 먼저 보는 것들 (ADR-051). 넓으면 두 칸씩 */}
      <section aria-label="절차 정보">
        <h4 className={head}>절차 정보</h4>
        <div className="grid gap-x-3 gap-y-2.5 @[16rem]:grid-cols-2">
          <label className="block @[16rem]:col-span-2 @[34rem]:col-span-1">
            <span className={lab}>현재 절차 단계</span>
            <SelectField name="procedure_stage" value={stage} onChange={(e) => setStage(e.target.value)}>
              <option value="">미입력</option>
              {STAGES.map((s) => (
                <option key={s} value={s}>
                  {STAGE_LABEL[s]}
                </option>
              ))}
            </SelectField>
          </label>
          <label className="block">
            <span className={lab}>최초 결과 통지일</span>
            <input type="date" name="decision_notified_on" value={noticeOn} onChange={(e) => setNoticeOn(e.target.value)} className={FIELD} />
          </label>
          <label className="block">
            <span className={lab}>체류 만료일</span>
            <input type="date" name="residence_expires_on" value={resExpires} onChange={(e) => setResExpires(e.target.value)} className={FIELD} />
          </label>
          <label className="block @[16rem]:col-span-2 @[34rem]:col-span-1">
            <span className={lab}>체류자격</span>
            <input
              type="text"
              name="residence_status"
              value={resStatus}
              maxLength={60}
              onChange={(e) => setResStatus(e.target.value)}
              placeholder="미입력 (예: G-1)"
              className={FIELD}
            />
          </label>
        </div>
        {due && (
          <p className={`mt-2 text-[13px] font-medium ${due.left < 0 ? "text-danger" : due.left <= 14 ? "text-warn" : "text-ink-soft"}`}>
            가장 가까운 기한: {deadlineText(due)} · {due.dueOn}
          </p>
        )}
      </section>

      <section aria-label="분류">
        <h4 className={head}>분류</h4>
        <div className="grid gap-x-3 gap-y-2.5 @[16rem]:grid-cols-2 @[34rem]:grid-cols-3">
          <div>
            <label htmlFor={countryId} className={lab}>
              국가
            </label>
            <ComboInput id={countryId} name="country" value={countryValue} onValueChange={setCountryValue} options={countries} label="국가" placeholder="미입력" />
          </div>
          <div>
            <label htmlFor={reasonId} className={lab}>
              사유
            </label>
            {/* 국가 칸과 같은 방식 — 누르면 목록, 글자를 치면 걸러진다. 정해진 사유만 고를 수 있고 비우면 미입력이다 */}
            <ComboInput id={reasonId} value={reasonText} onValueChange={changeReason} options={REASON_OPTIONS} label="사유" placeholder="미입력" strict />
            <input type="hidden" name="reason" value={reasonValue} />
          </div>
          <label className="block @[16rem]:col-span-2 @[34rem]:col-span-1">
            <span className={lab}>발생 연도</span>
            <input
              type="number"
              name="occurred_year"
              inputMode="numeric"
              min={OCCURRED_YEAR_MIN}
              max={yearMax}
              step={1}
              value={yearValue}
              onChange={(e) => setYearValue(e.target.value)}
              placeholder="모르면 비움"
              title="박해가 일어난 해를 원문에서 보고 적습니다. 모르면 비워 둡니다."
              aria-describedby={yearNoteId}
              className={FIELD}
            />
            <span id={yearNoteId} className="sr-only">
              박해가 일어난 해를 원문에서 보고 적습니다. 모르면 비워 둡니다.
            </span>
          </label>
        </div>
      </section>

      <fieldset aria-describedby={docsNoteId}>
        <legend className={head}>
          함께 낸 서류 <span className="font-normal text-muted">· 필수 아님, 있는 것만 체크</span>
        </legend>
        <span id={docsNoteId} className="sr-only">
          필수는 아닙니다. 있는 서류만 체크하세요.
        </span>
        {/* 넓으면 왼쪽 체크 칸, 오른쪽 드라이브 파일 이름 — 보면서 바로 체크한다. 좁으면 체크 칸은 두 줄씩, 파일 이름은 아래로 */}
        <div className="grid gap-x-6 gap-y-3 @[40rem]:grid-cols-2">
          <div className="grid grid-cols-1 gap-x-3 gap-y-1.5 @[16rem]:grid-cols-2 @[40rem]:grid-cols-1">
            {DOCUMENTS.map((d) => (
              <label key={d.key} className="flex items-center gap-2 text-[13px]">
                <input
                  type="checkbox"
                  name="documents"
                  value={d.key}
                  checked={docs.includes(d.key)}
                  onChange={(e) => setDocs((prev) => (e.target.checked ? [...prev, d.key] : prev.filter((k) => k !== d.key)))}
                  className="size-4 accent-accent"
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
                shown.map((f, i) => {
                  // 한 줄로 두고 길면 가운데를 줄인다 — 끝의 확장자(.pdf·.hwp)는 남긴다. 전체 이름은 마우스를 올리면 보인다
                  const dot = f.name.lastIndexOf(".");
                  const base = dot > 0 ? f.name.slice(0, dot) : f.name;
                  const ext = dot > 0 ? f.name.slice(dot) : "";
                  return (
                    <li key={`${i}-${f.name}`} title={f.name} className="flex min-w-0 whitespace-nowrap">
                      <span className="truncate">{base}</span>
                      <span className="shrink-0">{ext}</span>
                    </li>
                  );
                })
              )}
            </ul>
          )}
        </div>
        {shown.length === 0 && !driveLoading && (
          <div className="mt-1.5">
            <FilesNote files={files} />
          </div>
        )}
      </fieldset>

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
  const [done, setDone] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const rows = [
    suggestion.country && { label: "국가", value: suggestion.country.value, evidence: suggestion.country.evidence },
    suggestion.reason && { label: "사유", value: REASON_LABEL[suggestion.reason.value], evidence: suggestion.reason.evidence },
    ...suggestion.documents.map((d) => ({ label: "서류", value: DOCUMENT_LABEL[d.value], evidence: d.evidence })),
  ].filter((r): r is { label: string; value: string; evidence: string } => Boolean(r));

  // 제안이 없으면 자리를 차지하지 않는다
  if (rows.length === 0) return null;
  // 한 줄 요약 — 근거 낱말은 마우스를 올리면 보인다. 낱말을 찾은 결과일 뿐 저장은 실무자가 정리 항목 저장을 눌러야 된다.
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg bg-warn-soft/70 px-3 py-2 text-[13px]">
      <span className="font-semibold text-warn">원문 제안</span>
      <span className="min-w-0 text-ink-soft" title={rows.map((r) => `${r.label} ${r.value} ← 원문 "${r.evidence}"`).join("\n") + "\n낱말을 찾은 결과입니다. 원문을 확인한 뒤 저장하세요."}>
        {rows.map((r, i) => (
          <span key={i}>
            {i > 0 && " · "}
            {r.label} <strong className="font-semibold text-ink">{r.value}</strong>
          </span>
        ))}
      </span>
      <span aria-live="polite" className={`ml-auto text-xs font-medium text-ok transition-opacity duration-200 ${done ? "opacity-100" : "opacity-0"}`}>
        {done ? "아래 칸에 채웠습니다 · 확인 후 저장하세요" : ""}
      </span>
      <button
        type="button"
        onClick={() => {
          onFill();
          setDone(true);
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => setDone(false), 2600);
        }}
        className={`h-7 shrink-0 rounded-md border px-2.5 text-xs font-medium transition-all duration-200 active:scale-95 ${
          done ? "border-ok/50 bg-ok-soft text-ok" : "border-warn/40 bg-white text-warn hover:border-warn"
        }`}
      >
        {done ? "✓ 채움" : "칸에 채우기"}
      </button>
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
      {state.message && (!(state.ok && dirty) || state.warn) && (
        <p role="status" className={state.warn ? "text-[13px] font-medium text-warn" : state.ok ? "text-ok" : "text-danger"}>
          {state.message}
        </p>
      )}
    </div>
  );
}
