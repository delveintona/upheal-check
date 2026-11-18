import { PageLoading } from "@/components/page-loading";
import { Suspense } from "react";
import { OrgCategoryBar } from "@/components/org-category-bar";
import { OrgSearchBox } from "@/components/org-search-box";
import { OrgSections } from "@/components/org-sections";
import { SiteHeader } from "@/components/site-header";
import { ORG_CATEGORIES, countOrgs, filterSections } from "@/lib/orgs";

export const metadata = { title: "단체·기관 검색 | 아프로 APRO" };

// 첫 화면 머리글 검색창의 결과 — 모든 분류의 공개 단체·기관 이름에서 찾는다.
export default function OrgSearchPage({ searchParams }: PageProps<"/orgs/search">) {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <OrgCategoryBar />
      <Suspense fallback={<PageLoading className="mx-auto max-w-7xl px-4 py-10 sm:px-8" variant="cards" />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Results({ searchParams }: { searchParams: PageProps<"/orgs/search">["searchParams"] }) {
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw)?.trim() || undefined;
  const results = ORG_CATEGORIES.map((c) => ({ category: c, sections: filterSections(c.sections, q) })).filter(
    (r) => r.sections.length > 0,
  );
  const total = results.reduce((n, r) => n + countOrgs(r.sections), 0);

  return (
    <>
      <section className="border-b border-gray-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-8">
          <p className="text-xs font-semibold tracking-widest text-accent">관련 단체 정보</p>
          <h1 className="mt-1 text-2xl font-bold text-gray-900">단체·기관 검색</h1>
          <p className="mt-1 text-sm text-gray-500">국내 회원·해외 연대·정부·공공 기관·조력 요청 창구를 이름으로 찾습니다.</p>
          <OrgSearchBox action="/orgs/search" q={q} placeholder="단체·기관 이름 검색" />
        </div>
      </section>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-8">
        {q && (
          <p className="mb-6 text-gray-600">
            &ldquo;{q}&rdquo; 검색 결과 <strong className="text-gray-900">{total}</strong>곳
          </p>
        )}
        {q && results.length === 0 && (
          <p className="rounded bg-white px-4 py-10 text-center text-gray-500 shadow-sm">맞는 단체·기관이 없습니다.</p>
        )}
        {!q && <p className="rounded bg-white px-4 py-10 text-center text-gray-500 shadow-sm">찾을 단체·기관 이름을 입력하세요.</p>}
        {q &&
          results.map((r) => (
            <section key={r.category.slug} className="mb-6">
              <h2 className="mb-4 text-xl font-bold text-gray-900">{r.category.title}</h2>
              <OrgSections sections={r.sections} headingLevel={3} />
            </section>
          ))}
      </main>
    </>
  );
}
