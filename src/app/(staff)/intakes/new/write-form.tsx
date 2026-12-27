"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { createWrittenIntake } from "./actions";
import { OPTIONS, QUESTIONS, SECTIONS, type Question } from "@/lib/intake-schema";
import { onPath } from "@/lib/form-response";

// 사이트에서 직접 작성 (ADR-066) — 구글폼과 같은 문항을 8개 섹션으로. 실무자가 상담 내용을 옮겨 적는 화면이다.
// 분기상 오지 않는 문항(예: 처음 신청이면 과거 서류)은 접어 둔다. 필수 표시(*)는 폼 기준이고, 모르면 비워도 저장된다.
// 파일 문항은 사건을 만든 뒤 올린다(한 파일 4MB, 가상·비식별 파일만).

const FIELD = "h-9 w-full rounded-lg border border-line-strong bg-white px-2.5 text-[14px]";

export function WriteForm({ countries }: { countries: string[] }) {
  const router = useRouter();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<Record<string, File[]>>({});
  const [extra, setExtra] = useState<File[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null); // 저장은 됐지만 드라이브에는 못 올렸을 때 사건으로 가는 길
  const [pending, start] = useTransition();

  const map = useMemo(() => new Map(Object.entries(answers).filter(([, v]) => v.trim() !== "")), [answers]);
  const set = (id: string, v: string) => setAnswers((a) => ({ ...a, [id]: v }));
  const hidden = (q: Question) => onPath(q.id, map) === false;

  // 파일은 드라이브 사건 폴더(추가 서류)로 올리고, 드라이브가 안 되면 사이트에 보관한다 (ADR-069·070)
  async function upload(intakeId: string, list: File[], questionId: string | null) {
    if (list.length === 0) return null;
    const siteOnly: File[] = [];
    for (const f of list) {
      const one = new FormData();
      one.append("file", f, f.name);
      const res = await fetch(`/api/intakes/${intakeId}/files/drive`, { method: "POST", body: one }).catch(() => null);
      if (!res || !res.ok) siteOnly.push(f);
    }
    if (siteOnly.length === 0) return null;
    const fd = new FormData();
    for (const f of siteOnly) fd.append("files", f, f.name);
    if (questionId) fd.append("question_id", questionId);
    const res = await fetch(`/api/intakes/${intakeId}/files`, { method: "POST", body: fd });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
    return res.ok ? null : (data?.message ?? "파일을 올리지 못했습니다.");
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    start(async () => {
      setStep("사건을 만드는 중…");
      const r = await createWrittenIntake(answers);
      if (!r.ok) {
        setStep(null);
        setMessage(r.message);
        return;
      }
      const problems: string[] = [];
      for (const [qid, list] of Object.entries(files)) {
        setStep("파일을 올리는 중…");
        const err = await upload(r.id, list, qid);
        if (err) problems.push(err);
      }
      if (extra.length > 0) {
        setStep("파일을 올리는 중…");
        const err = await upload(r.id, extra, null);
        if (err) problems.push(err);
      }
      setStep(null);
      if (problems.length > 0) {
        // 사건은 이미 만들어졌다 — 파일은 사건 화면에서 다시 올릴 수 있다
        setMessage(`사건 ${r.case_no}은 저장했지만 일부 파일은 올리지 못했습니다: ${problems.join(" / ")} 사건 화면의 "문서 추가"에서 다시 올리세요.`);
        return;
      }
      if (!r.drive) {
        // 사건은 사이트에 저장됐지만 드라이브에는 올리지 못했다 — 알려 주고 사건을 열 길을 준다
        setMessage(`사건 ${r.case_no}을 저장했습니다. 구글 드라이브에는 올리지 못했습니다 — 드라이브 연결과 서비스 계정의 편집자 권한을 확인하세요.`);
        setSavedId(r.id);
        return;
      }
      router.push(`/intakes/${r.id}`);
    });
  }

  return (
    <form onSubmit={submit} className="max-w-3xl space-y-6">
      <p className="rounded-lg bg-canvas px-3 py-2 text-[13px] leading-5 text-ink-soft">
        구글폼과 같은 문항입니다. 상담에서 들은 내용을 옮겨 적으세요. <b>가상·비식별 데이터만</b> 입력합니다. * 표시는 폼에서 필수인 문항이지만 모르면 비워 둬도 저장됩니다. 처음
        신청/재신청과 진행 단계에 따라 해당하지 않는 문항은 접힙니다.
      </p>

      {SECTIONS.map((s, i) => {
        const qs = QUESTIONS.filter((q) => q.section === s.key);
        return (
          <fieldset key={s.key} className="rounded-xl border border-line bg-white">
            <legend className="ml-3 px-2 text-sm font-semibold">
              {i + 1}. {s.label}
            </legend>
            <div className="space-y-4 px-4 pb-4 pt-2">
              {qs.map((q, j) => {
                if (hidden(q)) return null;
                const head = q.group && q.group !== qs[j - 1]?.group ? <p className="-mb-2 border-t border-line-soft pt-3 text-xs font-semibold text-ink-soft">{q.group}</p> : null;
                return (
                  <div key={q.id}>
                    {head}
                    <Field q={q} value={answers[q.id] ?? ""} onChange={(v) => set(q.id, v)} countries={countries} files={files[q.id] ?? []} onFiles={(f) => setFiles((p) => ({ ...p, [q.id]: f }))} />
                  </div>
                );
              })}
            </div>
          </fieldset>
        );
      })}

      <fieldset className="rounded-xl border border-line bg-white">
        <legend className="ml-3 px-2 text-sm font-semibold">추가 문서</legend>
        <div className="px-4 pb-4 pt-2">
          <p className="mb-1.5 text-[13px] text-muted">폼 문항에 없는 문서(예: 상담 기록, 참고 자료)를 함께 올립니다. 한 파일 4MB까지.</p>
          <input type="file" multiple onChange={(e) => setExtra(Array.from(e.target.files ?? []))} className="block text-[13px]" aria-label="추가 문서 고르기" />
          {extra.length > 0 && <p className="mt-1 text-xs text-muted">{extra.map((f) => f.name).join(", ")}</p>}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="h-10 rounded-lg bg-ink px-5 text-sm font-medium text-white hover:bg-accent-dark disabled:opacity-60">
          {pending ? (step ?? "저장 중…") : "사건으로 저장"}
        </button>
        {message && (
          <p role="alert" className="text-[13px] text-danger">
            {message}
          </p>
        )}
        {savedId && (
          <a href={`/intakes/${savedId}`} className="text-[13px] font-medium text-ink underline underline-offset-2">
            사건 열기
          </a>
        )}
      </div>
    </form>
  );
}

function Field({
  q,
  value,
  onChange,
  countries,
  files,
  onFiles,
}: {
  q: Question;
  value: string;
  onChange: (v: string) => void;
  countries: string[];
  files: File[];
  onFiles: (f: File[]) => void;
}) {
  const opts = OPTIONS[q.id];
  const label = (
    <span className="mb-1 block text-[13px] text-ink-soft">
      <span className="mr-1.5 tabular-nums text-muted">{q.id}</span>
      {q.title}
      {q.required ? " *" : ""}
    </span>
  );
  if (q.type === "file")
    return (
      <label className="block">
        {label}
        <input type="file" multiple onChange={(e) => onFiles(Array.from(e.target.files ?? []))} className="block text-[13px]" />
        {files.length > 0 && <span className="mt-1 block text-xs text-muted">{files.map((f) => f.name).join(", ")}</span>}
      </label>
    );
  if (q.type === "multi" && opts) {
    const chosen = value ? value.split(", ") : [];
    return (
      <fieldset>
        <legend>{label}</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
          {opts.map((o) => (
            <label key={o} className="flex items-center gap-1.5 text-[14px]">
              <input
                type="checkbox"
                checked={chosen.includes(o)}
                onChange={(e) => onChange((e.target.checked ? [...chosen, o] : chosen.filter((c) => c !== o)).join(", "))}
                className="size-4 accent-neutral-950"
              />
              {o}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }
  if (opts)
    return (
      <label className="block">
        {label}
        <select value={value} onChange={(e) => onChange(e.target.value)} className={FIELD}>
          <option value="">선택 안 함</option>
          {opts.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      </label>
    );
  if (q.type === "date")
    return (
      <label className="block">
        {label}
        <input type="date" value={value} onChange={(e) => onChange(e.target.value)} className={FIELD} />
      </label>
    );
  if (q.type === "long")
    return (
      <label className="block">
        {label}
        <textarea value={value} onChange={(e) => onChange(e.target.value)} rows={4} className="w-full rounded-lg border border-line-strong bg-white p-2.5 text-[14px] leading-6" />
      </label>
    );
  const listId = q.id === "Q02" ? "countries-list" : undefined;
  return (
    <label className="block">
      {label}
      <input type="text" value={value} onChange={(e) => onChange(e.target.value)} list={listId} className={FIELD} autoComplete="off" />
      {listId && (
        <datalist id={listId}>
          {countries.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      )}
    </label>
  );
}
