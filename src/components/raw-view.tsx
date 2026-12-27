"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { structureRaw, type RawBlock, type Reference } from "@/lib/raw-structure";

// 원문 보기 — 긴 서식(22쪽)을 한눈에 맞춰 볼 수 있게 한다 (ADR-055·056).
// 흰 바탕·검은 글씨. 보이는 모양만 바꿀 뿐 글자는 고치거나 빼지 않으며 "글자 그대로"를 누르면 받은 그대로 보인다.
// reference: 같은 서식으로 쓴 다른 사건의 원문과 비교한 기준. 다른 사건에도 똑같이 있는 줄은 서식에 인쇄된 글(회색, 접을 수 있음),
//            이 사건에만 있는 줄은 적어 넣은 글(검정)로 보인다. 기준이 없으면 가르지 않고 그대로 보인다(틀린 구분을 보이지 않는다).
// hint: 구금 확인 표현 — 원문에서 그 글자를 표시하고, 위의 안내를 누르면 그 위치로 이동한다(누를 때마다 다음 위치).

type Mode = "table" | "plain";

export const RawView = memo(function RawView({
  text,
  big = false,
  hint = null,
  notice = false,
  jumpKey = null,
  reference = null,
}: {
  text: string;
  big?: boolean;
  hint?: string | null; // 표시할 글자(구금 확인 표현)
  notice?: boolean; // 위에 "구금 여부를 확인하세요" 안내를 보일지(이미 구금으로 확정한 사건이면 끈다)
  jumpKey?: object | null; // 값이 새로 들어올 때마다 첫 위치로 이동(목록의 "구금 확인"을 누를 때마다 새 값)
  reference?: Reference | null;
}) {
  const [mode, setMode] = useState<Mode>("table");
  const [fold, setFold] = useState(true); // 서식 글 접기
  const [opened, setOpened] = useState<Set<number>>(() => new Set()); // 펼친 서식 글 덩어리
  const box = useRef<HTMLDivElement>(null);
  const at = useRef(-1);
  const blocks = useMemo(() => structureRaw(text, reference), [text, reference]);
  const size = big ? "text-[18px] leading-8" : "text-[15px] leading-7";
  // 서식에 인쇄된 줄(회색)에는 표시하지 않는다 — 질문에 이미 "구금"이 들어 있어, 거기로 가면 정작 적어 넣은 곳을 못 본다 (ADR-058)
  const isTpl = useCallback((line: string) => !!reference && reference.kindAt([line.trim()], 0) === "tpl", [reference]);
  const count = useMemo(
    () => (hint ? text.split("\n").reduce((n, l) => (isTpl(l) ? n : n + l.split(hint).length - 1), 0) : 0),
    [text, hint, isTpl],
  );

  // 글 안의 hint를 표시한다 — 글자는 그대로 두고 감싸기만 한다
  const hl = useCallback(
    (s: string): React.ReactNode => {
      if (!hint || count === 0) return s;
      const parts = s.split(hint);
      if (parts.length === 1) return s;
      return parts.flatMap((part, i) =>
        i < parts.length - 1
          ? [
              part,
              <mark key={i} data-raw-hit className="raw-hit">
                {hint}
              </mark>,
            ]
          : [part],
      );
    },
    [hint, count],
  );

  // 원문이 든 스크롤 칸만 움직인다 (scrollIntoView는 바깥 화면까지 끌고 간다). 화면 밖 덩어리는 높이를 어림으로 두어 한 번 더 맞춘다.
  const centerIn = useCallback((el: HTMLElement, align: "center" | "start") => {
    let sc: HTMLElement | null = el.parentElement;
    while (sc && !/(auto|scroll)/.test(getComputedStyle(sc).overflowY)) sc = sc.parentElement;
    if (!sc) return;
    const scroller = sc;
    const go = (behavior: ScrollBehavior) => {
      const off = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      scroller.scrollTo({ top: Math.max(0, scroller.scrollTop + off - (align === "center" ? scroller.clientHeight / 2 : 12)), behavior });
    };
    go("smooth");
    setTimeout(() => go("auto"), 450);
  }, []);

  const jump = () => {
    const marks = box.current?.querySelectorAll<HTMLElement>("[data-raw-hit]");
    if (!marks || marks.length === 0) return;
    at.current = (at.current + 1) % marks.length;
    marks.forEach((m, i) => m.classList.toggle("raw-hit-active", i === at.current));
    centerIn(marks[at.current], "center");
  };

  useEffect(() => {
    if (!jumpKey) return;
    at.current = -1;
    const t = setTimeout(jump, 300); // 패널이 넓어지는 움직임이 끝난 뒤
    return () => clearTimeout(t);
  }, [jumpKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const sections = useMemo(
    () => blocks.flatMap((b, i) => (b.t === "section" || b.t === "file" ? [{ i, label: b.t === "file" ? b.name : b.text }] : [])),
    [blocks],
  );
  const goSection = (i: number) => {
    const el = box.current?.querySelector<HTMLElement>(`[data-raw-block="${i}"]`);
    if (el) centerIn(el, "start");
  };

  const body = useMemo(
    () => render(blocks, hl, fold && !!reference, opened, (i) => setOpened((s) => new Set(s).add(i))),
    [blocks, hl, fold, reference, opened],
  );
  // 받은 그대로 — 줄마다 표시하되 서식 글 줄은 표시하지 않는다
  const plainBody = useMemo(() => text.split("\n").map((l, i, arr) => [isTpl(l) ? l : hl(l), i < arr.length - 1 ? "\n" : ""]), [text, hl, isTpl]);

  return (
    <div ref={box} className="@container bg-white text-neutral-950">
      {notice && hint && count > 0 && (
        <button
          type="button"
          onClick={jump}
          className="mb-3 flex w-full cursor-pointer flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg bg-warn-soft px-3 py-2 text-left text-[13px] text-warn hover:ring-1 hover:ring-warn/40"
        >
          <span>
            원문에 &ldquo;{hint}&rdquo; 표현이 {count}곳 있습니다. 구금 여부를 확인하세요.
          </span>
          <span className="font-semibold underline underline-offset-2">눌러서 그 위치로 이동 →</span>
        </button>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div role="group" aria-label="원문 보기 방식" className="inline-flex rounded-lg bg-neutral-100 p-0.5 text-[13px]">
          {(
            [
              ["table", "나눠서 보기"],
              ["plain", "글자 그대로"],
            ] as [Mode, string][]
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={mode === k}
              onClick={() => {
                at.current = -1;
                setMode(k);
              }}
              className={`h-7 rounded-md px-3 ${mode === k ? "bg-white font-semibold text-neutral-950 shadow-sm" : "text-neutral-600 hover:text-neutral-950"}`}
            >
              {label}
            </button>
          ))}
        </div>
        {mode === "table" && reference && (
          <label className="flex cursor-pointer items-center gap-1.5 text-[13px] text-neutral-700">
            <input type="checkbox" checked={fold} onChange={(e) => setFold(e.target.checked)} className="size-3.5 accent-neutral-950" />
            서식 글 접기
          </label>
        )}
      </div>

      {mode === "table" && (
        <p className="mb-3 text-xs leading-5 text-neutral-500">
          {reference ? (
            <>
              같은 서식을 쓴 다른 사건 {reference.groupSize}건과 비교했습니다. <b className="text-neutral-950">굵고 조금 큰 글씨</b>는 이 사건에만 있는 글(적어 넣은 내용),
              보통 글씨는 그 사건들에도 똑같이 있는 글(서식에 인쇄된 글)입니다.
            </>
          ) : (
            <>같은 서식을 쓴 다른 사건이 쌓이면 서식에 인쇄된 글과 적어 넣은 내용을 자동으로 나눠 보여 줍니다. 지금은 가르지 않고 그대로 보입니다.</>
          )}
        </p>
      )}

      {mode === "table" && sections.length >= 3 && (
        <nav aria-label="원문 바로가기" className="mb-4 flex flex-wrap gap-1.5">
          {sections.map((s) => (
            <button
              key={s.i}
              type="button"
              onClick={() => goSection(s.i)}
              className="max-w-full truncate rounded-md border border-neutral-200 bg-white px-2 py-1 text-xs text-neutral-700 hover:border-neutral-400 hover:text-neutral-950"
              title={s.label}
            >
              {s.label}
            </button>
          ))}
        </nav>
      )}

      {mode === "plain" ? <div className={`whitespace-pre-wrap break-words ${size}`}>{plainBody}</div> : <div className={size}>{body}</div>}
    </div>
  );
});

function render(blocks: RawBlock[], hl: (s: string) => React.ReactNode, fold: boolean, opened: Set<number>, open: (i: number) => void) {
  return blocks.map((b, i) => {
    switch (b.t) {
      case "file":
        return (
          <div key={i} data-raw-block={i} className="cv-auto mb-3 mt-6 flex items-center gap-2 border-l-4 border-neutral-950 bg-neutral-100 px-3 py-2 first:mt-0">
            {b.no && <span className="shrink-0 rounded bg-white px-1.5 py-0.5 text-[0.8em] font-semibold tabular-nums text-neutral-700">{b.no}</span>}
            <span className="min-w-0 break-all font-semibold">{hl(b.name)}</span>
          </div>
        );
      case "section":
        return (
          <h3 key={i} data-raw-block={i} className="cv-auto mb-2 mt-6 border-l-4 border-neutral-300 pl-3 font-bold first:mt-0">
            {hl(b.text)}
          </h3>
        );
      case "page":
        return (
          <p key={i} className="cv-auto my-4 border-t border-dashed border-neutral-200 pt-1 text-right text-[11px] text-neutral-400">
            {b.text}
          </p>
        );
      case "opts":
        // 표시한 것만 진하게
        return (
          <div key={i} className="cv-auto my-1.5 flex flex-wrap gap-1.5">
            {b.options.map((o, k) => (
              <span
                key={k}
                className={`rounded-md px-2 py-0.5 text-[0.9em] ${o.checked ? "bg-neutral-950 font-semibold text-white" : "border border-neutral-300 text-neutral-800"}`}
              >
                <span className="sr-only">{o.checked ? "표시함 " : "표시 안 함 "}</span>
                {o.checked ? "✓ " : ""}
                {hl(o.text)}
              </span>
            ))}
          </div>
        );
      case "lines": {
        if (b.kind === "own") {
          // 적어 넣은 내용 — 검정, 왼쪽 막대로 눈에 띄게
          return (
            <p key={i} className="cv-auto my-1.5 whitespace-pre-wrap break-words text-[calc(1em+1px)] font-bold text-neutral-950">
              {hl(b.text)}
            </p>
          );
        }
        if (b.kind === "unk") {
          // 가르지 않은 글 — 보통 글씨
          return (
            <p key={i} className="cv-auto my-1 whitespace-pre-wrap break-words text-neutral-950">
              {hl(b.text)}
            </p>
          );
        }
        // 서식에 인쇄된 글 — 회색. 접으면 내용 바로 앞의 두 줄(질문과 번역)만 남기고 나머지는 접는다
        const lines = b.text.split("\n");
        const folded = fold && lines.length > 3 && !opened.has(i);
        const shown = folded ? lines.slice(-2) : lines;
        return (
          <div key={i} className="cv-auto my-1">
            {folded && (
              <button
                type="button"
                onClick={() => open(i)}
                className="mb-0.5 cursor-pointer rounded px-1 text-xs text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              >
                ⋯ 서식 글 {lines.length - 2}줄 접힘 · 눌러서 펼치기
              </button>
            )}
            <p className="whitespace-pre-wrap break-words text-neutral-950">{shown.join("\n")}</p>
          </div>
        );
      }
    }
  });
}
