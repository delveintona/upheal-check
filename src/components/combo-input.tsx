"use client";

import { useEffect, useId, useRef, useState } from "react";

// 고르기 + 직접 입력 칸 (ADR-037). <input list>+datalist는 아래 화살표만 보이고 값이 있으면 목록이 거의 안 떠서 바꿨다.
// - 처음 누르면 목록 전체가 열린다(사유 고르기 칸처럼). 열린 채 한 번 더 누르면 글자 전체가 선택돼 바로 덮어 쓸 수 있다.
// - 글자를 치면 그 글자가 든 항목만 남긴다. 목록에 없는 값도 그대로 쓸 수 있다(자유 입력).
// - 키보드: ↓ 열기·다음, ↑ 이전, Enter 고르기, Esc 닫기. role="combobox" + listbox + aria-activedescendant.
// 값이 정해진 칸(상태·담당자·부족한 항목)은 DB 제약이 있어 이것 대신 SelectField를 쓴다.
// 사유는 값이 정해져 있지만 국가 칸과 같은 방식으로 고르게 strict로 쓴다(ADR-049) — 목록에 있는 값만 남는다.

// 상세정보 칸 공통 모양 — 고르기 칸과 입력 칸이 같은 높이·테두리·화살표로 보이게
export const FIELD =
  "h-9 w-full rounded-lg border border-line-strong bg-white px-2.5 text-[13px] text-ink placeholder:text-muted focus:border-ink focus:outline-none disabled:opacity-60";

function Chevron() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

// 값이 정해진 칸 — 브라우저 기본 고르기(키보드·화면 읽기 그대로)에 ComboInput과 같은 모양만 입힌다
export function SelectField({ className = "", ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className={`relative block ${className}`}>
      <select {...props} className={`${FIELD} cursor-pointer appearance-none pr-8`} />
      <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-muted">
        <Chevron />
      </span>
    </span>
  );
}

export function ComboInput({
  id,
  name,
  value: controlled,
  defaultValue = "",
  onValueChange,
  options,
  placeholder,
  label,
  strict = false,
  className = "",
  "aria-describedby": describedBy,
}: {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  options: readonly string[];
  placeholder?: string;
  label?: string; // 목록 이름(화면 읽기용) — 예: "국가" → "국가 목록"
  strict?: boolean; // 목록에 있는 값만 받는다 — 없는 글자를 남기고 칸을 떠나면 마지막으로 고른 값으로 돌아간다. 비우는 것은 된다
  className?: string;
  "aria-describedby"?: string;
}) {
  const auto = useId();
  const inputId = id ?? `${auto}-input`;
  const listId = `${auto}-list`;
  const [inner, setInner] = useState(defaultValue);
  const value = controlled ?? inner;
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false); // 열린 뒤 글자를 쳤는가 — 치기 전에는 목록 전체를 보인다
  const [active, setActive] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  // strict: 마지막으로 목록에 있던 값(또는 빈 값) — 칸을 떠날 때 돌아갈 곳
  const [kept, setKept] = useState(value);
  const valid = (v: string) => v.trim() === "" || options.includes(v.trim());
  // 값은 바깥에서도 바뀐다(제안 채우기 등) — 목록에 있는 값이면 그때마다 기억해 둔다
  if (strict && valid(value) && kept !== value.trim()) setKept(value.trim());

  const q = value.trim().toLowerCase();
  const shown = typed && q ? options.filter((o) => o.toLowerCase().includes(q)) : [...options];

  const change = (v: string) => {
    if (controlled === undefined) setInner(v);
    onValueChange?.(v);
  };

  const show = () => {
    setOpen(true);
    setTyped(false);
    setActive(options.indexOf(value)); // 지금 값이 목록에 있으면 그 줄에서 시작
  };

  const close = () => {
    setOpen(false);
    setTyped(false);
    setActive(-1);
  };

  const pick = (v: string) => {
    change(v);
    close();
    inputRef.current?.focus();
  };

  // 고른 줄이 목록 밖에 있으면 보이게 넘긴다(목록을 처음 열 때 지금 값 줄도)
  useEffect(() => {
    if (!open || active < 0) return;
    (listRef.current?.children[active] as HTMLElement | undefined)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  return (
    <div className={`relative ${className}`}>
      <input
        ref={inputRef}
        id={inputId}
        name={name}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        aria-describedby={describedBy}
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        onClick={() => {
          if (!open) show();
          else inputRef.current?.select(); // 두 번째 누름: 글자 전체 선택 → 치면 바뀐다
        }}
        onChange={(e) => {
          change(e.target.value);
          setOpen(true);
          setTyped(true);
          // strict: 걸러진 첫 줄을 바로 가리킨다 — Enter로 고른다
          const t = e.target.value.trim().toLowerCase();
          setActive(strict && t && options.some((o) => o.toLowerCase().includes(t)) ? 0 : -1);
        }}
        onBlur={() => {
          if (strict && !valid(value)) change(kept);
          else if (strict && value !== value.trim()) change(value.trim());
          close();
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return; // 한글 조합 중 Enter·화살표는 글자 입력에 맡긴다
          if (e.key === "ArrowDown") {
            e.preventDefault();
            if (!open || e.altKey) show();
            else if (shown.length) setActive(Math.min(active + 1, shown.length - 1));
          } else if (e.key === "ArrowUp") {
            if (!open) return;
            e.preventDefault();
            if (e.altKey) close();
            else if (shown.length) setActive(Math.max(active - 1, 0));
          } else if (e.key === "Enter") {
            if (!open) return; // 닫혀 있으면 폼 제출 그대로
            e.preventDefault();
            if (active >= 0 && shown[active] !== undefined) pick(shown[active]);
            else close();
          } else if (e.key === "Escape") {
            if (!open) return;
            e.preventDefault();
            e.stopPropagation(); // 확인 상자 등 바깥 Esc 처리로 번지지 않게
            close();
          }
        }}
        className={`${FIELD} pr-8`}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={open ? "목록 닫기" : "목록 열기"}
        onMouseDown={(e) => e.preventDefault()} // 입력 칸 초점을 잃지 않게
        onClick={() => {
          inputRef.current?.focus();
          if (open) close();
          else show();
        }}
        className="absolute inset-y-0 right-0 flex w-8 items-center justify-center text-muted hover:text-ink"
      >
        <Chevron />
      </button>
      <ul
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label={label ? `${label} 목록` : "목록"}
        hidden={!open || shown.length === 0}
        onMouseDown={(e) => e.preventDefault()} // 목록 스크롤 막대를 눌러도 입력 칸 초점이 남게
        className="absolute inset-x-0 top-full z-20 mt-1 max-h-56 overflow-auto rounded-lg border border-line-strong bg-white py-1 text-[13px] shadow-md"
      >
        {shown.map((o, i) => (
          <li
            key={o}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={o === value}
            onMouseDown={(e) => e.preventDefault()}
            onMouseEnter={() => setActive(i)}
            onClick={() => pick(o)}
            className={`flex cursor-pointer items-center justify-between gap-2 px-2.5 py-1.5 ${i === active ? "bg-canvas" : ""} ${o === value ? "font-semibold" : ""}`}
          >
            <span className="truncate">{o}</span>
            {o === value && (
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M5 12l5 5 9-10" />
              </svg>
            )}
          </li>
        ))}
      </ul>
      {open && typed && q && shown.length === 0 && (
        <p className="absolute inset-x-0 top-full z-20 mt-1 rounded-lg border border-line-strong bg-white px-2.5 py-1.5 text-xs text-muted shadow-md">
          {strict ? "목록에 없는 값입니다. 목록에서 골라 주세요." : "목록에 없는 값입니다. 입력한 그대로 저장됩니다."}
        </p>
      )}
    </div>
  );
}
