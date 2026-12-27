// 화면을 불러오는 동안 보이는 뼈대 화면 — "불러오는 중…" 글자 대신 쓴다 (ADR-043).
// 제목 줄 + 표/카드 모양이 은은하게 깜빡인다. 화면 읽기 프로그램에는 label만 읽힌다.
// 움직임을 줄이는 설정(prefers-reduced-motion)이면 깜빡이지 않는다.

const bar = "rounded bg-gray-200/80 animate-pulse motion-reduce:animate-none";

export function PageLoading({
  label = "불러오는 중",
  message,
  variant = "list",
  className = "",
}: {
  label?: string;
  message?: string; // 눈에 보이는 안내 문장 — 오래 걸리는 화면에서 기다려 달라고 알릴 때. 글자가 밝았다 어두워지게 깜빡인다
  variant?: "list" | "cards" | "form";
  className?: string;
}) {
  return (
    <div role="status" aria-live="polite" className={`space-y-5 ${className}`}>
      <span className="sr-only">{message ?? label}</span>
      {message && (
        <p aria-hidden className="animate-pulse text-sm font-medium text-ink-soft motion-reduce:animate-none">
          {message}
        </p>
      )}
      <div aria-hidden className="space-y-5">
        <div className="space-y-2">
          <div className={`${bar} h-6 w-48`} />
          <div className={`${bar} h-3.5 w-72 max-w-full`} />
        </div>

        {variant === "cards" && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="space-y-3 rounded-xl border border-gray-200 p-4">
                <div className={`${bar} h-4 w-2/3`} />
                <div className={`${bar} h-3 w-full`} />
                <div className={`${bar} h-3 w-4/5`} />
              </div>
            ))}
          </div>
        )}

        {variant === "form" && (
          <div className="max-w-xl space-y-4">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="space-y-1.5">
                <div className={`${bar} h-3 w-24`} />
                <div className={`${bar} h-9 w-full`} />
              </div>
            ))}
          </div>
        )}

        {variant === "list" && (
          <div className="divide-y divide-gray-200 rounded-xl border border-gray-200">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="flex items-center gap-4 px-4 py-3.5">
                <div className={`${bar} h-4 w-24 shrink-0`} />
                <div className={`${bar} h-4 min-w-0 flex-1`} />
                <div className={`${bar} hidden h-4 w-16 shrink-0 sm:block`} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
