"use client";

// 인쇄 창을 연다 — 인쇄 창에서 "PDF로 저장"을 고르면 파일로도 남길 수 있다
export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="h-9 rounded-lg bg-ink px-4 text-[13px] font-medium text-white hover:bg-accent-dark print:hidden"
    >
      인쇄 · PDF로 저장
    </button>
  );
}
