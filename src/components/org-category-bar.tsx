import Link from "next/link";
import { ORG_CATEGORIES, type OrgCategory } from "@/lib/orgs";

// 공개 하위 화면에서 머리글 바로 아래에 두는 분류 버튼 막대 (ADR-017).
export function OrgCategoryBar({ active }: { active?: OrgCategory["slug"] }) {
  return (
    <nav aria-label="단체 분류" className="border-b border-gray-200 bg-white">
      <div className="mx-auto flex max-w-7xl gap-2 overflow-x-auto px-4 py-3 sm:px-8">
        {ORG_CATEGORIES.map((c) => (
          <Link
            key={c.slug}
            href={`/orgs/${c.slug}`}
            aria-current={c.slug === active ? "page" : undefined}
            className={`shrink-0 whitespace-nowrap rounded px-4 py-2 text-sm ${
              c.slug === active
                ? "bg-accent font-semibold text-white"
                : "border border-gray-200 bg-white text-gray-600 hover:bg-accent-light hover:text-accent-dark"
            }`}
          >
            {c.title}
          </Link>
        ))}
      </div>
    </nav>
  );
}
