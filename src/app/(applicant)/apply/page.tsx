import { PageLoading } from "@/components/page-loading";
import Link from "next/link";
import { Suspense } from "react";
import { requireApplicant } from "@/lib/dal";
import { getDraft, mySubmissions, portalEnabled } from "@/lib/applicant";
import { APPLICANT_STATUS_LABEL, INFO_ITEM_LABEL } from "@/lib/labels";
import { RespondForm } from "./respond-form";

export default function ApplyHomePage({ searchParams }: PageProps<"/apply">) {
  return (
    <Suspense fallback={<PageLoading label="불러오는 중 / Loading" />}>
      <ApplyHome searchParams={searchParams} />
    </Suspense>
  );
}

async function ApplyHome({ searchParams }: { searchParams: PageProps<"/apply">["searchParams"] }) {
  await requireApplicant();
  if (!(await portalEnabled())) return <PortalClosed />;

  const [submissions, draft, params] = await Promise.all([mySubmissions(), getDraft(), searchParams]);
  const submitted = typeof params.submitted === "string" ? params.submitted : null;

  return (
    <div className="space-y-6">
      {submitted && (
        <p role="status" className="rounded border border-green-200 bg-green-50 px-4 py-3 text-green-800">
          제출했습니다. 접수번호 <strong>{submitted}</strong> / Submitted. Reference number <strong>{submitted}</strong>
        </p>
      )}

      <section className="rounded bg-white shadow-sm p-4">
        <h1 className="text-lg font-semibold">조력 요청 / Request legal help</h1>
        <p className="mt-1 text-gray-600">
          무슨 일이 있었는지 정해진 항목에 따라 적어 주세요. 쓰신 문장은 고치지 않고 그대로 전달됩니다.
          <br />
          <span className="text-gray-500">
            Describe what happened, section by section. Your words are passed on exactly as written.
          </span>
        </p>
        <Link
          href="/apply/new"
          className="mt-4 inline-block rounded bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-dark"
        >
          {draft ? "작성 중인 요청 이어서 쓰기 / Continue your draft" : "새 요청 작성 / Start a new request"}
        </Link>
      </section>

      <section className="rounded bg-white shadow-sm">
        <header className="border-b border-gray-200 px-4 py-3">
          <h2 className="font-medium">제출 현황 / Your requests</h2>
        </header>
        {submissions.length === 0 ? (
          <p className="px-4 py-6 text-gray-500">아직 제출한 요청이 없습니다. / No requests yet.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {submissions.map((s) => (
              <li key={s.case_no} className="space-y-3 px-4 py-4">
                <div className="flex flex-wrap items-center gap-3">
                  <strong>{s.case_no}</strong>
                  <span className="text-gray-500">{s.received_at}</span>
                  <span className="rounded border border-gray-300 px-2 py-0.5 text-xs">
                    {APPLICANT_STATUS_LABEL[s.status].ko} / {APPLICANT_STATUS_LABEL[s.status].en}
                  </span>
                </div>
                {s.open_requests.map((r) => (
                  <div key={r.id} className="space-y-2 rounded border border-amber-200 bg-amber-50 p-3">
                    <p className="font-medium text-amber-900">추가로 알려 주세요 / Please tell us more</p>
                    {r.items.length > 0 && (
                      <ul className="list-disc pl-5 text-amber-900">
                        {r.items.map((i) => (
                          <li key={i}>
                            {INFO_ITEM_LABEL[i].ko} / {INFO_ITEM_LABEL[i].en}
                          </li>
                        ))}
                      </ul>
                    )}
                    {r.message && <p className="text-amber-900">&ldquo;{r.message}&rdquo;</p>}
                    {r.responded ? (
                      <p className="text-gray-600">답변을 보냈습니다. 확인을 기다리는 중입니다. / Answer sent. Waiting for review.</p>
                    ) : (
                      <RespondForm requestId={r.id} />
                    )}
                  </div>
                ))}
              </li>
            ))}
          </ul>
        )}
      </section>
      <StaffApplyNote />
    </div>
  );
}

// 구글로 들어왔지만 실무자인 사람이 단체를 골라 가입을 신청하는 길 (ADR-064)
function StaffApplyNote() {
  return (
    <p className="text-xs text-gray-500">
      단체 실무자이신가요?{" "}
      <Link href="/join/org" className="font-medium text-accent hover:underline">
        실무자로 가입 신청하기
      </Link>
    </p>
  );
}

function PortalClosed() {
  return (
    <section className="rounded bg-white shadow-sm p-6">
      <h1 className="text-lg font-semibold">아직 온라인 접수를 받지 않습니다</h1>
      <p className="mt-1 text-gray-500">Online requests are not open yet.</p>
      <p className="mt-4 text-gray-700">
        개인정보를 안전하게 다룰 준비가 끝나면 이곳에서 조력을 요청할 수 있습니다. 그전에는 기존 방법(메일·인테이크
        폼)으로 연락해 주세요.
        <br />
        <span className="text-gray-500">
          You will be able to request help here once we are ready to handle your personal information safely. Until
          then, please contact us the usual way (email or intake form).
        </span>
      </p>
      <div className="mt-4">
        <StaffApplyNote />
      </div>
    </section>
  );
}
