import { CasePage } from "@/components/case-page";

// 사건 기록 DB — 예전 이름 "과거 사건" (ADR-039, 주소는 /search 그대로) — 종결된 사건, 종결일·걸린 기간 (시안 3, ADR-021)
export default function PastCasesPage({ searchParams }: PageProps<"/search">) {
  return <CasePage scope="closed" heading="사건 기록 DB" searchParams={searchParams} />;
}
