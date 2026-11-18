import { CasePage } from "@/components/case-page";

// 접수 사건 (주소는 /similar 그대로) — 종결 전 사건 전체, 미배정은 "나에게 배정" (시안 2, ADR-021)
export default function ReceivedCasesPage({ searchParams }: PageProps<"/similar">) {
  return <CasePage scope="open" heading="접수 사건" searchParams={searchParams} />;
}
