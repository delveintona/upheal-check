import { PageLoading } from "@/components/page-loading";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { OrgCategoryBar } from "@/components/org-category-bar";
import { OrgSearchBox } from "@/components/org-search-box";
import { OrgSections } from "@/components/org-sections";
import { SiteHeader } from "@/components/site-header";
import { ORG_CATEGORIES, countOrgs, filterSections, getOrgCategory } from "@/lib/orgs";

export function generateStaticParams() {
  return ORG_CATEGORIES.map((c) => ({ category: c.slug }));
}

export async function generateMetadata({ params }: PageProps<"/orgs/[category]">) {
  const category = getOrgCategory((await params).category);
  return { title: category ? `${category.title} | 아프로 APRO` : "아프로 APRO" };
}

// 머리글 → 분류 버튼 막대 → 제목·설명 → 검색창 → 단체 카드 (ADR-017)
export default function OrgListPage({ params, searchParams }: PageProps<"/orgs/[category]">) {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <Suspense fallback={<PageLoading className="mx-auto max-w-7xl px-4 py-10 sm:px-8" variant="cards" />}>
        <OrgList params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function OrgList({
  params,
  searchParams,
}: {
  params: PageProps<"/orgs/[category]">["params"];
  searchParams: PageProps<"/orgs/[category]">["searchParams"];
}) {
  const category = getOrgCategory((await params).category);
  if (!category) notFound();
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw)?.trim() || undefined;
  const sections = filterSections(category.sections, q);

  return (
    <>
      <OrgCategoryBar active={category.slug} />
      <section className="border-b border-gray-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-8">
          <p className="text-xs font-semibold tracking-widest text-accent">관련 단체 정보</p>
          <h1 className="mt-1 text-2xl font-bold text-gray-900">{category.title}</h1>
          <p className="mt-1 text-sm text-gray-500">{category.description}</p>
          <OrgSearchBox action={`/orgs/${category.slug}`} q={q} placeholder={`${category.title}에서 이름 검색`} />
        </div>
      </section>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-8">
        {q && (
          <p className="mb-6 text-gray-600">
            &ldquo;{q}&rdquo; 검색 결과 <strong className="text-gray-900">{countOrgs(sections)}</strong>곳
          </p>
        )}
        {sections.length === 0 ? (
          <p className="rounded bg-white px-4 py-10 text-center text-gray-500 shadow-sm">
            맞는 단체가 없습니다. 다른 이름으로 찾거나{" "}
            <a href={`/orgs/search?q=${encodeURIComponent(q ?? "")}`} className="text-accent hover:underline">
              모든 분류에서 찾아 보세요
            </a>
            .
          </p>
        ) : (
          <OrgSections sections={sections} />
        )}

        {category.source && (
          <p className="text-xs text-gray-400">
            출처:{" "}
            <a href={category.source.url} target="_blank" rel="noopener noreferrer" className="underline">
              {category.source.label}
            </a>
            , 2026-10-16 기준. 단체 정보가 바뀌었으면 원 출처를 확인하세요.
          </p>
        )}
      </main>
    </>
  );
}
