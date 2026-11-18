import { CasePage } from "@/components/case-page";

// 담당 사건(예전 이름 "배정된 사건") — 로그인한 실무자가 맡은 종결 전 사건 (시안 1, ADR-021)
export default function MinePage({ searchParams }: PageProps<"/mine">) {
  return <CasePage scope="mine" heading="담당 사건" searchParams={searchParams} />;
}
