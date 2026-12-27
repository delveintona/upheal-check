"use client";

import { useEffect, useState, useTransition } from "react";
import { loadSummary, summarizeCase } from "@/app/(staff)/case-actions";
import { parseSummaryItems } from "@/lib/summary-parse";
import { FileList, useCaseFiles } from "@/app/(staff)/intakes/[id]/received-files";

// 원문 요약 상자 (ADR-061) — 누를 때만 요약한다. 요약은 참고용이고 원문은 그대로다.
// 외부 AI(Google Gemini)로 이 사건의 원문이 전송되므로 가상·비식별 데이터에서만 쓴다.
// 모델이 마크다운 기호(#, **)를 섞어 보내면 글자만 남긴다
const plain = (t: string) => t.replace(/^#{1,6}\s*/gm, "").replace(/\*\*/g, "");

// "- 항목: 내용" 줄을 항목·내용으로 나눈다. 이 모양이 아닌 줄은 항목 없이 그대로 둔다
function parts(text: string) {
  return plain(text)
    .split("\n")
    .map((l) => l.trim().replace(/^[-•]\s*/, ""))
    .filter(Boolean)
    .map((l) => {
      const m = l.match(/^([^:：]{1,14})[:：]\s*(.*)$/);
      return m ? { label: m[1].trim(), body: m[2].trim() } : { label: "", body: l };
    });
}

// **굵게** · !!빨간 글씨!! 표시를 꾸밈으로 바꾼다 (표시는 글자에서 빠진다)
function styled(t: string): React.ReactNode[] {
  return t.split(/(\*\*.+?\*\*|!!.+?!!)/g).map((p, i) =>
    p.startsWith("**") && p.endsWith("**") && p.length > 4 ? (
      <strong key={i} className="font-bold">
        {p.slice(2, -2)}
      </strong>
    ) : p.startsWith("!!") && p.endsWith("!!") && p.length > 4 ? (
      <strong key={i} className="font-bold text-danger">
        {p.slice(2, -2)}
      </strong>
    ) : (
      p
    ),
  );
}

type Row = { label: string; body: string; quote: string; source: string };
// 새 형식(JSON: 항목·내용·근거)이면 그대로, 옛 형식이면 "- 항목: 내용" 줄로 나눈다
function rows(text: string): Row[] {
  try {
    const d = JSON.parse(text) as { items?: { label: string; text: string; quote?: string; source?: string }[] };
    if (d.items?.length) return d.items.map((i) => ({ label: i.label, body: i.text, quote: i.quote ?? "", source: i.source ?? "" }));
  } catch {
    // 저장 형식이 아니다 — 깨진 JSON이어도 항목 모양을 찾아 본다
  }
  const found = parseSummaryItems(text);
  if (found.length > 0) return found.map((i) => ({ label: i.label, body: i.text, quote: "", source: "" }));
  return parts(text).map((p) => ({ ...p, quote: "", source: "" })); // 옛 형식
}

export function AiSummaryBox({ intakeId, caseNo, onEvidence }: { intakeId: string; caseNo: string; onEvidence?: (quote: string) => void }) {
  const { files } = useCaseFiles(caseNo, []);
  const [showFiles, setShowFiles] = useState(false);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [summary, setSummary] = useState<{ text: string; at: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [open, setOpen] = useState(true);
  const [pending, start] = useTransition();

  useEffect(() => {
    let alive = true;
    loadSummary(intakeId)
      .then((r) => {
        if (!alive) return;
        setEnabled(r.enabled);
        setSummary(r.saved);
      })
      .catch(() => alive && setEnabled(false));
    return () => {
      alive = false;
    };
  }, [intakeId]);

  if (enabled === null || enabled === false) return null; // 키가 없으면 기능이 보이지 않는다

  const run = (force: boolean) => {
    setMsg(null);
    start(async () => {
      const r = await summarizeCase(intakeId, force);
      if (r.ok) setSummary({ text: r.text, at: r.at });
      else setMsg(r.message);
    });
  };

  return (
    <section aria-label="AI 요약" className="@container mt-3.5 rounded-[10px] border border-line bg-canvas p-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-[13px] font-semibold text-ink">AI 요약</h3>
        <span className="text-xs text-muted">참고용 · 원문이 아닙니다</span>
        <div className="ml-auto flex gap-1.5">
          {summary && (
            <button type="button" onClick={() => setOpen((v) => !v)} className="h-7 rounded-md border border-line-strong bg-white px-2 text-xs text-ink-soft hover:bg-canvas">
              {open ? "접기" : "펼치기"}
            </button>
          )}
          <button
            type="button"
            disabled={pending}
            onClick={() => run(!!summary)}
            className="h-7 rounded-md bg-ink px-2.5 text-xs font-medium text-white hover:bg-accent-dark disabled:opacity-60"
          >
            {pending ? "요약하는 중…" : summary ? "다시 요약" : "요약하기"}
          </button>
        </div>
      </div>
      {!summary && !pending && (
        <p className="mt-1.5 text-xs text-muted">누르면 이 사건의 원문이 외부 AI(Google Gemini)로 전송됩니다. 가상·비식별 데이터에서만 쓰세요.</p>
      )}
      {pending && <p className="mt-2 animate-pulse text-xs text-ink-soft">요약하는 중입니다. 잠시만 기다려 주세요.</p>}
      {msg && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {msg}
        </p>
      )}
      {summary && open && (
        <>
          <dl className="mt-2.5 rounded-md border border-line bg-white">
            {rows(summary.text).map((r, i) => {
              const warn = /시급|빠진|확인/.test(r.label);
              const none = r.body === "원문에 없음";
              return (
                <div key={i} className="group relative grid gap-x-3 gap-y-0.5 border-t border-line-soft px-3 py-2 first:border-t-0 @[28rem]:grid-cols-[6.5rem_1fr]">
                  {r.label && <dt className={`text-[13px] font-semibold ${warn ? "text-danger" : "text-ink-soft"}`}>{r.label}</dt>}
                  <dd className={`min-w-0 text-[14px] leading-6 ${none ? "text-muted" : "text-ink"} ${r.label ? "" : "col-span-2"}`}>
                    {r.quote && onEvidence ? (
                      <button
                        type="button"
                        onClick={() => onEvidence(r.quote)}
                        aria-label={`${r.body.replace(/\*\*|!!/g, "")} — 근거를 원본에서 보기`}
                        className="cursor-pointer text-left underline decoration-dotted decoration-neutral-400 underline-offset-4 hover:decoration-ink focus-visible:decoration-ink"
                      >
                        {styled(r.body)}
                      </button>
                    ) : (
                      styled(r.body)
                    )}
                    {r.quote && (
                      <span
                        role="tooltip"
                        className="pointer-events-none invisible absolute inset-x-2 top-full z-20 mt-0.5 rounded-lg border border-line-strong bg-white p-2.5 text-[13px] leading-5 text-ink opacity-0 shadow-lg transition-opacity duration-100 group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100"
                      >
                        <span className="mb-0.5 block text-xs font-semibold text-muted">원문 근거{r.source ? ` · 출처 파일: ${r.source}` : ""}</span>
                        <span className="block whitespace-pre-wrap break-words font-medium">{r.quote}</span>
                        {onEvidence && <span className="mt-1 block text-xs text-muted">눌러서 원본의 그 자리로 이동 →</span>}
                      </span>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
          {files.length > 0 && (
            <div className="mt-2">
              <button
                type="button"
                aria-expanded={showFiles}
                onClick={() => setShowFiles((v) => !v)}
                className="text-xs font-medium text-ink-soft underline underline-offset-2 hover:text-ink"
              >
                드라이브 원본 파일 {files.length}개 {showFiles ? "접기" : "보기"}
              </button>
              {showFiles && (
                <div className="mt-1.5 rounded-md border border-line bg-white p-3 text-[13px]">
                  <FileList files={files} />
                </div>
              )}
            </div>
          )}
          <p className="mt-1.5 text-xs text-muted">AI가 만든 요약이라 틀릴 수 있습니다. 밑줄 친 문장에 마우스를 올리면 원문 근거가 보이고, 누르면 원본의 그 자리로 이동합니다 · {new Date(summary.at).toLocaleString("ko-KR")}</p>
        </>
      )}
    </section>
  );
}
