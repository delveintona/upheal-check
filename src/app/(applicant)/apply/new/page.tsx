import { PageLoading } from "@/components/page-loading";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireApplicant } from "@/lib/dal";
import { getDraft, portalEnabled } from "@/lib/applicant";
import { ApplicantForm } from "./applicant-form";

export default function NewRequestPage() {
  return (
    <div className="space-y-4">
      <Link href="/apply" className="text-gray-500 hover:underline">
        ← 제출 현황 / Your requests
      </Link>
      <Suspense fallback={<PageLoading variant="form" label="불러오는 중 / Loading" />}>
        <NewRequest />
      </Suspense>
    </div>
  );
}

async function NewRequest() {
  await requireApplicant();
  if (!(await portalEnabled())) redirect("/apply");
  const draft = await getDraft();

  return (
    <>
      <h1 className="text-lg font-semibold">조력 요청 작성 / Write your request</h1>
      <ApplicantForm draft={draft?.answers ?? {}} savedAt={draft?.updated_at ?? null} />
    </>
  );
}
