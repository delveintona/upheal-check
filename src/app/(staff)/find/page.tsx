import { CasePage } from "@/components/case-page";

// 위쪽 고정 검색창 결과 — 종결 여부와 상관없이 접수번호·원문 글자로 찾는다 (ADR-021)
export default function FindPage({ searchParams }: PageProps<"/find">) {
  return <CasePage scope="all" heading="사건 찾기" searchParams={searchParams} />;
}
