import Link from "next/link";

// 대시보드의 "배정받은 사건" — 내가 맡은 사건 목록(담당 사건)으로 간다. 우측 패널은 한 사건만 열리므로(ADR-059) 여러 건을 한꺼번에 열지 않는다.
export function MyCasesButton({ total }: { total: number }) {
  if (total === 0) return <p className="flex h-9 items-center text-sm text-muted">배정받은 사건이 없습니다</p>;
  return (
    <Link
      href="/mine"
      className="flex h-9 items-center gap-1.5 rounded-lg bg-ink px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-accent-dark"
    >
      배정받은 사건
      <span className="tabular-nums font-normal opacity-80">{total}건</span>
    </Link>
  );
}
