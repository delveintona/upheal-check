import Link from "next/link";

// 단체 목록 화면 설명 아래 검색창 — GET 폼이라 JS 없이 동작하고 ?q=로 공유된다.
export function OrgSearchBox({ action, q, placeholder }: { action: string; q?: string; placeholder: string }) {
  return (
    <form action={action} method="get" role="search" data-link-menu="off" className="mt-4 flex max-w-xl gap-2">
      <input
        type="search"
        name="q"
        defaultValue={q}
        placeholder={placeholder}
        aria-label={placeholder}
        className="w-full rounded border border-gray-300 bg-white px-3 py-2 text-sm focus:border-accent focus:outline-none"
      />
      <button type="submit" className="shrink-0 rounded bg-accent px-5 py-2 text-sm font-semibold text-white hover:bg-accent-dark">
        검색
      </button>
      {q && (
        <Link href={action} className="shrink-0 rounded border border-gray-300 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">
          초기화
        </Link>
      )}
    </form>
  );
}
