"use client";

import { useActionState, useState } from "react";
import { findGaps, readAnswers, type AnswerField, type Answers } from "@/lib/completeness";
import { REASON_LABEL } from "@/lib/labels";
import { REASONS } from "@/lib/types";
import { saveDraftAction, submitAction, type ApplicantFormState } from "../actions";

const initial: ApplicantFormState = { ok: false, message: null };
const box = "w-full rounded border border-gray-300 px-3 py-2 focus:border-accent focus:outline-none";

const REASON_EN: Record<(typeof REASONS)[number], string> = {
  war: "War",
  disaster: "Disaster",
  political: "Political",
  religion: "Religion",
  other: "Other",
};

type Prompt = { field: AnswerField; ko: string; en: string; hintKo: string; hintEn: string; rows: number };

const PROMPTS: Prompt[] = [
  {
    field: "when",
    ko: "언제",
    en: "When",
    hintKo: "날짜를 모르면 연도·월·계절이라도 적어 주세요.",
    hintEn: "If you do not know the date, write the year, month or season.",
    rows: 2,
  },
  {
    field: "where",
    ko: "어디서",
    en: "Where",
    hintKo: "도시·마을·건물 등 장소를 적어 주세요.",
    hintEn: "Write the city, town, building or other place.",
    rows: 2,
  },
  {
    field: "who",
    ko: "누가",
    en: "Who",
    hintKo: "누가 위협하거나 해쳤나요? 이름을 몰라도 어떤 사람·단체인지 적어 주세요.",
    hintEn: "Who threatened or harmed you? If you do not know names, describe the person or group.",
    rows: 2,
  },
  {
    field: "what",
    ko: "무슨 일이 있었나요",
    en: "What happened",
    hintKo: "무엇을 당했는지, 몇 번이었는지 일어난 순서대로 적어 주세요.",
    hintEn: "What was done to you and how many times, in the order it happened.",
    rows: 8,
  },
  {
    field: "why",
    ko: "왜 돌아갈 수 없나요",
    en: "Why you cannot return",
    hintKo: "돌아가면 어떤 일이 생길 것 같은지 적어 주세요.",
    hintEn: "What do you think would happen if you returned?",
    rows: 4,
  },
  {
    field: "needs",
    ko: "필요한 도움",
    en: "Help needed",
    hintKo: "선택 사항 · 예: 난민 면접 준비, 이의신청, 소송",
    hintEn: "Optional · e.g. preparing for the refugee interview, appeal, court case",
    rows: 2,
  },
];

export function ApplicantForm({ draft, savedAt }: { draft: Answers; savedAt: string | null }) {
  const [answers, setAnswers] = useState<Answers>(draft);
  const [saveState, saveAction, saving] = useActionState(saveDraftAction, initial);
  const [submitState, submit, submitting] = useActionState(submitAction, initial);
  const gaps = findGaps(answers);
  const gapsByField = new Map(gaps.map((g) => [g.field, g]));

  return (
    <form
      action={submit}
      onChange={(e) => setAnswers(readAnswers(new FormData(e.currentTarget)))}
      className="space-y-6"
    >
      <section className="space-y-4 rounded bg-white shadow-sm p-4">
        <h2 className="font-medium">기본 정보 / Basic information</h2>
        <Field label="출신국" en="Country of origin" gap={gapsByField.get("country")}>
          <input id="f-country" name="country" defaultValue={draft.country} className={box} />
        </Field>
        <label className="block">
          <span className="mb-1 block text-gray-700">
            주된 사유 <span className="text-gray-500">/ Main reason</span>
          </span>
          <select name="reason" defaultValue={draft.reason ?? ""} className={box}>
            <option value="">선택 안 함 / Not selected</option>
            {REASONS.map((r) => (
              <option key={r} value={r}>
                {REASON_LABEL[r]} / {REASON_EN[r]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-gray-700">
            작성 언어 <span className="text-gray-500">/ Language you are writing in</span>
          </span>
          <input name="language" defaultValue={draft.language} placeholder="예: 영어 / English" className={box} />
        </label>
        <fieldset>
          <legend className="mb-1 text-gray-700">
            지금 머무는 곳 <span className="text-gray-500">/ Where are you now?</span>
          </legend>
          <div className="space-y-1">
            <label className="flex items-center gap-2">
              <input type="radio" name="location" value="detained" defaultChecked={draft.location === "detained"} />
              공항 또는 외국인보호소 / At an airport or immigration detention centre
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="location" value="other" defaultChecked={draft.location === "other"} />
              그 외 장소 / Elsewhere
            </label>
          </div>
        </fieldset>
      </section>

      <section className="space-y-4 rounded bg-white shadow-sm p-4">
        <h2 className="font-medium">있었던 일 / What happened to you</h2>
        {PROMPTS.map((p) => (
          <Field key={p.field} label={p.ko} en={p.en} gap={gapsByField.get(p.field)}>
            <p className="mb-1 text-xs text-gray-500">
              {p.hintKo} / {p.hintEn}
            </p>
            <textarea id={`f-${p.field}`} name={p.field} rows={p.rows} defaultValue={draft[p.field]} className={box} />
          </Field>
        ))}
      </section>

      <section aria-live="polite" className="rounded bg-white shadow-sm p-4">
        <h2 className="font-medium">빠진 내용 확인 / Check for missing details</h2>
        <p className="mt-1 text-xs text-gray-500">
          문장을 고쳐 주지 않습니다. 비어 있거나 구체적이지 않은 곳만 알려 드립니다. / We never rewrite your words. We
          only point out sections that are empty or not specific.
        </p>
        {gaps.length === 0 ? (
          <p className="mt-3 text-green-700">빠진 항목이 없습니다. / Nothing is missing.</p>
        ) : (
          <ul className="mt-3 space-y-1">
            {gaps.map((g) => (
              <li key={`${g.field}-${g.severity}`}>
                <a href={`#f-${g.field}`} className={g.severity === "missing" ? "text-red-700" : "text-amber-700"}>
                  {g.severity === "missing" ? "빈칸" : "구체성"} · {g.ko}
                </a>
                <span className="ml-1 text-xs text-gray-500">{g.en}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3 rounded bg-white shadow-sm p-4">
        <label className="flex items-start gap-2">
          <input type="checkbox" name="confirm" className="mt-1" />
          <span>
            제출하면 내용을 고칠 수 없다는 것을 이해했습니다. 부족한 내용은 나중에 요청을 받으면 추가로 보낼 수 있습니다.
            <br />
            <span className="text-gray-500">
              I understand I cannot edit after submitting. I can send more details later if asked.
            </span>
          </span>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={submitting}
            className="rounded bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-dark disabled:opacity-60"
          >
            {submitting ? "제출 중…" : "제출 / Submit"}
          </button>
          <button
            type="submit"
            formAction={saveAction}
            formNoValidate
            disabled={saving}
            className="rounded border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50 disabled:opacity-60"
          >
            {saving ? "저장 중…" : "임시 저장 / Save draft"}
          </button>
          {savedAt && !saveState.message && (
            <span className="text-xs text-gray-500">마지막 저장 / Last saved: {formatTime(savedAt)}</span>
          )}
        </div>
        {[saveState, submitState].map(
          (s, i) =>
            s.message && (
              <p key={i} role={s.ok ? "status" : "alert"} className={s.ok ? "text-green-700" : "text-red-700"}>
                {s.message}
              </p>
            ),
        )}
      </section>
    </form>
  );
}

function Field({
  label,
  en,
  gap,
  children,
}: {
  label: string;
  en: string;
  gap?: { severity: "missing" | "vague" };
  children: React.ReactNode;
}) {
  return (
    <div>
      <span className="mb-1 flex items-center gap-2 text-gray-700">
        {label} <span className="text-gray-500">/ {en}</span>
        {gap && (
          <span
            className={`rounded px-1.5 py-0.5 text-xs ${gap.severity === "missing" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}
          >
            {gap.severity === "missing" ? "빈칸 / Empty" : "구체적이지 않음 / Not specific"}
          </span>
        )}
      </span>
      {children}
    </div>
  );
}

function formatTime(iso: string) {
  return new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" }).format(
    new Date(iso),
  );
}
