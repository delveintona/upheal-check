"use client";

import { memo, useEffect, useMemo, useState } from "react";
import { loadFormRow } from "@/app/(staff)/case-actions";
import { QUESTIONS, SECTIONS, SUMMARY_IDS, MASKED_IDS, type Question, type SectionKey } from "@/lib/intake-schema";
import { consentState, mapFormRow, mapRawText, maskValue, splitFiles, stageMismatch, stateOf, type FormRow, type ItemState } from "@/lib/form-response";

// 인테이크 응답 보기 (ADR-063) — 구글폼의 모든 문항과 응답을 8개 묶음으로 본다. 읽기만 하고 응답은 고치거나 번역·요약하지 않는다.
// 값이 없으면 "응답 없음", 분기상 오지 않는 것이 확실할 때만 "해당 없음", 오지 않는데 값이 있으면 숨기지 않고 "확인 필요".
// 전화번호·이메일·생년월일은 가려 두고 눌러서 본다(접근 권한을 대신하지 않는다). 응답은 텍스트로만 그린다.

const TONE: Record<ItemState, string> = {
  answered: "",
  none: "text-muted",
  na: "text-muted",
  check: "text-warn",
};

export const FormResponses = memo(function FormResponses({ rawText, formRow }: { rawText: string; formRow?: FormRow | null }) {
  const mapped = useMemo(() => (formRow && formRow.length > 0 ? mapFormRow(formRow) : mapRawText(rawText)), [rawText, formRow]);
  const a = mapped.answers;
  const [sec, setSec] = useState<SectionKey>("basic");
  const [onlyAnswered, setOnlyAnswered] = useState(false);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState<Set<string>>(() => new Set()); // 가림을 푼 문항
  const [open, setOpen] = useState<Set<string>>(() => new Set()); // 펼친 긴 답변

  const states = useMemo(() => new Map(QUESTIONS.map((x) => [x.id, stateOf(x.id, a)])), [a]);
  const counts = useMemo(() => {
    const m = new Map<SectionKey, { done: number; total: number }>();
    for (const s of SECTIONS) m.set(s.key, { done: 0, total: 0 });
    for (const x of QUESTIONS) {
      const c = m.get(x.section)!;
      if (states.get(x.id) === "na") continue; // 오지 않는 문항은 문항 수에서 뺀다
      c.total++;
      if (a.has(x.id)) c.done++;
    }
    return m;
  }, [a, states]);

  const q = query.trim().toLowerCase();
  const matches = (x: Question) => !q || x.title.toLowerCase().includes(q) || x.id.toLowerCase() === q || (a.get(x.id) ?? "").toLowerCase().includes(q);
  const visible = (x: Question) => (!onlyAnswered || a.has(x.id)) && matches(x);
  const list = QUESTIONS.filter((x) => x.section === sec && visible(x));
  const searching = q !== "";
  const consent = consentState(a);
  const toggle = (set: Set<string>, id: string, fn: (s: Set<string>) => void) => {
    const n = new Set(set);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    fn(n);
  };

  const summary = SUMMARY_IDS.map((id) => ({ id, q: QUESTIONS.find((x) => x.id === id)!, v: a.get(id) }));

  return (
    <div className="@container text-sm text-ink">
      {consent !== "yes" && (
        <p role="status" className="mb-3 rounded-lg bg-warn-soft px-3 py-2 text-[13px] text-warn">
          개인정보 제공 동의(Q73)가 {consent === "no" ? "‘동의하지 않음’입니다" : "비어 있습니다"}. 동의를 확인한 뒤 다루세요.
        </p>
      )}
      {stageMismatch(a) && (
        <p role="status" className="mb-3 rounded-lg bg-warn-soft px-3 py-2 text-[13px] text-warn">
          확인 필요 — Q14(난민재신청 여부)와 Q25(첫번째 난민신청 여부)의 응답이 서로 다릅니다. 둘 다 아래에 그대로 보입니다.
        </p>
      )}
      {mapped.source === "raw_text" && mapped.ambiguous.size > 0 && (
        <p className="mb-3 rounded-lg bg-canvas px-3 py-2 text-xs leading-5 text-muted">
          이 사건은 빈 칸이 빠진 원문이라, 제목이 같은 문항({[...mapped.ambiguous].join("·")})은 순서를 확인할 수 없습니다. 원본에서 확인하세요.
        </p>
      )}

      <dl className="mb-4 grid gap-x-4 gap-y-1.5 rounded-lg border border-line bg-white p-3 @[30rem]:grid-cols-2">
        {summary.map(({ id, q: x, v }) => (
          <div key={id} className="flex min-w-0 gap-2">
            <dt className="w-[5.5rem] shrink-0 text-xs text-muted">{x.title.replace(/\(.*$/, "")}</dt>
            <dd className={`min-w-0 break-words ${v ? "font-medium" : "text-muted"}`}>{v ? v.split("\n")[0] : "응답 없음"}</dd>
          </div>
        ))}
      </dl>

      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="min-w-0 grow">
          <span className="sr-only">문항 검색</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="문항·응답 검색"
            autoComplete="off"
            className="h-8 w-full rounded-lg border border-line-strong bg-white px-2.5 text-[13px]"
          />
        </label>
        <label className="flex cursor-pointer items-center gap-1.5 text-[13px] text-ink-soft">
          <input type="checkbox" checked={onlyAnswered} onChange={(e) => setOnlyAnswered(e.target.checked)} className="size-3.5 accent-neutral-950" />
          응답한 항목만 보기
        </label>
      </div>

      <div className="flex flex-col gap-3 @[44rem]:flex-row @[44rem]:items-start">
        {/* 넓으면 왼쪽 목차, 좁으면 위의 고르기 */}
        <label className="@[44rem]:hidden">
          <span className="sr-only">섹션 고르기</span>
          <select value={sec} onChange={(e) => setSec(e.target.value as SectionKey)} className="h-9 w-full rounded-lg border border-line-strong bg-white px-2 text-[13px]">
            {SECTIONS.map((s, i) => {
              const c = counts.get(s.key)!;
              return (
                <option key={s.key} value={s.key}>
                  {i + 1}. {s.label} ({c.done}/{c.total})
                </option>
              );
            })}
          </select>
        </label>
        <nav aria-label="응답 섹션" className="hidden w-48 shrink-0 flex-col gap-0.5 @[44rem]:flex">
          {SECTIONS.map((s, i) => {
            const c = counts.get(s.key)!;
            const on = sec === s.key;
            return (
              <button
                key={s.key}
                type="button"
                aria-current={on ? "true" : undefined}
                onClick={() => setSec(s.key)}
                className={`flex items-baseline justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] ${on ? "bg-ink font-semibold text-white" : "text-ink-soft hover:bg-canvas"}`}
              >
                <span className="min-w-0">
                  {i + 1}. {s.label}
                </span>
                <span className={`shrink-0 text-xs tabular-nums ${on ? "text-white/80" : "text-muted"}`}>
                  {c.done}/{c.total}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="min-w-0 grow">
          {searching && list.length === 0 && <p className="text-[13px] text-muted">이 섹션에는 맞는 문항이 없습니다. 다른 섹션도 확인하세요.</p>}
          <ul className="divide-y divide-line-soft rounded-lg border border-line bg-white">
            {list.map((x, i) => {
              const st = states.get(x.id)!;
              const raw = a.get(x.id);
              const masked = MASKED_IDS.has(x.id) && !shown.has(x.id);
              const long = !!raw && (raw.length > 160 || raw.split("\n").length > 3);
              const expanded = open.has(x.id);
              const prev = list[i - 1];
              return (
                <li key={x.id}>
                  {x.group && x.group !== prev?.group && <p className="border-b border-line-soft bg-canvas px-3 py-1.5 text-xs font-semibold text-ink-soft">{x.group}</p>}
                  <div className="px-3 py-2.5">
                    <p className="flex flex-wrap items-baseline gap-x-2 text-[13px] text-muted">
                      <span className="tabular-nums">{x.id}</span>
                      <span className="min-w-0 break-words">
                        {x.title}
                        {x.required ? " *" : ""}
                      </span>
                      {st === "check" && <span className="rounded bg-warn-soft px-1.5 py-0.5 text-xs font-semibold text-warn">확인 필요</span>}
                      {mapped.ambiguous.has(x.id) && <span className="text-xs text-muted">· 순서 확인 필요</span>}
                    </p>
                    {st === "check" && <p className="mt-0.5 text-xs text-warn">앞 문항의 응답과 맞지 않는 경로인데 값이 있습니다. 응답을 고치면서 이전 값이 남았을 수 있습니다.</p>}
                    {raw ? (
                      <div className="mt-1">
                        {x.type === "file" ? (
                          <Files value={raw} />
                        ) : (
                          <p className={`whitespace-pre-wrap break-words text-[14px] leading-6 ${long && !expanded ? "line-clamp-3" : ""}`}>{masked ? maskValue(x.id, raw) : raw}</p>
                        )}
                        <div className="mt-0.5 flex gap-3 text-xs">
                          {long && x.type !== "file" && (
                            <button type="button" onClick={() => toggle(open, x.id, setOpen)} className="text-ink-soft underline underline-offset-2 hover:text-ink">
                              {expanded ? "접기" : "전체 보기"}
                            </button>
                          )}
                          {MASKED_IDS.has(x.id) && (
                            <button type="button" onClick={() => toggle(shown, x.id, setShown)} className="text-ink-soft underline underline-offset-2 hover:text-ink">
                              {shown.has(x.id) ? "다시 가리기" : "보기"}
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <p className={`mt-1 text-[14px] ${TONE[st]}`}>{st === "na" ? "해당 없음" : "응답 없음"}</p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          {sec === "etc" && mapped.unmatched.length > 0 && (
            <section aria-label="미분류 항목" className="mt-3 rounded-lg border border-line bg-white">
              <h3 className="border-b border-line-soft bg-canvas px-3 py-1.5 text-xs font-semibold text-ink-soft">미분류 항목 {mapped.unmatched.length}개 — 폼 설정에 없는 열</h3>
              <ul className="divide-y divide-line-soft">
                {mapped.unmatched.map((u, i) => (
                  <li key={i} className="px-3 py-2.5">
                    <p className="break-words text-[13px] text-muted">{u.h}</p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-[14px] leading-6">{u.v}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
});

// 파일 응답 — http/https 주소만 링크로 만들고 자동으로 불러오거나 미리보기하지 않는다
function Files({ value }: { value: string }) {
  return (
    <ul className="space-y-1">
      {splitFiles(value).map((f, i) => (
        <li key={i} className="break-all text-[14px]">
          {f.url ? (
            <a href={f.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="text-accent-dark underline underline-offset-2 hover:no-underline">
              {f.text}
            </a>
          ) : (
            f.text
          )}
        </li>
      ))}
    </ul>
  );
}

// 응답 보기 — 시트 한 줄을 열 순서 그대로 저장해 둔 사건(form_row)이면 그것으로, 아니면 원문 줄로 읽는다
export function FormView({ id, rawText }: { id: string; rawText: string }) {
  const [row, setRow] = useState<FormRow | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    loadFormRow(id)
      .then((r) => alive && setRow(r))
      .catch(() => alive && setRow(null));
    return () => {
      alive = false;
    };
  }, [id]);
  if (row === undefined) return <p className="text-[13px] text-muted">불러오는 중…</p>;
  return <FormResponses rawText={rawText} formRow={row} />;
}
