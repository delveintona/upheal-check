"use client";

// 되돌리기 어려운 동작 앞에서 한 번 더 묻는다 — 브라우저 확인 창 대신 화면 안에서 (ADR-029).
// confirmType="submit"이면 감싼 form을 그대로 보낸다. Esc나 "취소"로 물러난다.
export function ConfirmBox({
  message,
  confirmLabel,
  cancelLabel = "취소",
  onConfirm,
  onCancel,
  confirmType = "button",
}: {
  message: string;
  confirmLabel: string;
  cancelLabel?: string; // 확인 상자를 연 버튼이 "취소"일 때는 "그대로 두기" 등으로 헷갈리지 않게
  onConfirm?: () => void;
  onCancel: () => void;
  confirmType?: "button" | "submit";
}) {
  return (
    <div
      role="alertdialog"
      aria-label={message}
      onKeyDown={(e) => e.key === "Escape" && onCancel()}
      className="space-y-2 rounded-lg border border-[#F2C9B5] bg-[#FDF3EE] p-3 text-[13px] text-ink"
    >
      <p>{message}</p>
      <div className="flex gap-2">
        <button
          type={confirmType}
          autoFocus
          onClick={onConfirm}
          className="h-8 whitespace-nowrap rounded-lg bg-ink px-3.5 font-medium text-white hover:bg-accent-dark"
        >
          {confirmLabel}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="h-8 whitespace-nowrap rounded-lg border border-line-strong bg-white px-3.5 font-medium hover:bg-canvas"
        >
          {cancelLabel}
        </button>
      </div>
    </div>
  );
}
