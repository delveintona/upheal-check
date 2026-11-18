import { PageLoading } from "@/components/page-loading";
import Link from "next/link";
import { Suspense } from "react";
import { requireStaff } from "@/lib/dal";
import { listNeedsInfoWithoutRequest, listOpenInfoRequests } from "@/lib/info-requests";
import { INFO_ITEM_LABEL } from "@/lib/labels";

export default function NeedsInfoPage() {
  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold text-ink">보완 요청</h1>
        <p className="mt-1 text-sm text-muted">아직 종료되지 않은 보완 요청입니다. 답변이 도착한 건이 맨 위, 요청 내용 없이 상태만 &lsquo;보완 요청&rsquo;인 사건은 맨 아래에 있습니다.</p>
      </div>
      <Suspense fallback={<PageLoading />}>
        <NeedsInfoContent />
      </Suspense>
    </div>
  );
}

const STALE_DAYS = 7;

async function NeedsInfoContent() {
  await requireStaff();
  const requests = await listOpenInfoRequests();
  const statusOnly = await listNeedsInfoWithoutRequest(requests);

  return (
    <section className="rounded-xl border border-line bg-white">
      <div className="border-b border-line px-4 py-3 text-muted">
        진행 중 <strong className="text-ink">{requests.length}</strong>건 · 답변 도착{" "}
        <strong className="text-ink">{requests.filter((r) => r.response_text).length}</strong>건
        {statusOnly.length > 0 && (
          <>
            {" "}
            · 요청 내용 없음 <strong className="text-ink">{statusOnly.length}</strong>건
          </>
        )}
        <span className="ml-2 text-xs text-gray-400">{STALE_DAYS}일 넘게 기다린 요청은 빨간색으로 표시됩니다</span>
      </div>
      {requests.length + statusOnly.length === 0 ? (
        <p className="px-4 py-10 text-center text-muted">진행 중인 보완 요청이 없습니다.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-gray-50 text-muted">
              <tr>
                <Th>접수번호</Th>
                <Th>상태</Th>
                <Th>요청 항목</Th>
                <Th>요청일</Th>
                <Th>경과</Th>
                <Th>요청자</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {requests.map((r) => {
                const days = r.waiting_days;
                return (
                  <tr key={r.id} className="hover:bg-gray-50">
                    <td className="whitespace-nowrap px-4 py-2">
                      {r.intake ? (
                        <Link href={`/intakes/${r.intake.id}`} className="font-medium text-accent hover:underline">
                          {r.intake.case_no}
                        </Link>
                      ) : (
                        "—"
                      )}
                      {r.intake?.is_detained && (
                        <span className="ml-2 rounded border border-red-300 bg-red-50 px-1.5 py-0.5 text-xs text-red-700">
                          구금
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2">
                      {r.response_text ? (
                        <span className="rounded border border-green-200 bg-green-50 px-1.5 py-0.5 text-xs text-green-800">
                          답변 도착
                        </span>
                      ) : (
                        <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-xs text-amber-800">
                          답변 대기
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2">
                      {r.items.length > 0 ? (
                        r.items.map((i) => INFO_ITEM_LABEL[i].ko).join(", ")
                      ) : (
                        <span className="text-muted">{r.message}</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2">
                      {new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short" }).format(
                        new Date(r.requested_at),
                      )}
                    </td>
                    <td
                      className={`whitespace-nowrap px-4 py-2 ${days >= STALE_DAYS && !r.response_text ? "font-medium text-red-700" : ""}`}
                    >
                      {days}일
                    </td>
                    <td className="whitespace-nowrap px-4 py-2">{r.requested_by?.name || "—"}</td>
                  </tr>
                );
              })}
              {statusOnly.map((c) => (
                <tr key={`status-${c.id}`} className="hover:bg-gray-50">
                  <td className="whitespace-nowrap px-4 py-2">
                    <Link href={`/intakes/${c.id}#info-request`} className="font-medium text-accent hover:underline">
                      {c.case_no}
                    </Link>
                    {c.is_detained && (
                      <span className="ml-2 rounded border border-red-300 bg-red-50 px-1.5 py-0.5 text-xs text-red-700">
                        구금
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2">
                    <span className="rounded border border-line px-1.5 py-0.5 text-xs text-muted">요청 내용 없음</span>
                  </td>
                  <td className="px-4 py-2 text-muted">상태만 &lsquo;보완 요청&rsquo;으로 바뀌었습니다. 사건에서 무엇을 요청했는지 기록하세요.</td>
                  <td className="px-4 py-2 text-muted">—</td>
                  <td className="px-4 py-2 text-muted">—</td>
                  <td className="px-4 py-2 text-muted">—</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return <th className="whitespace-nowrap px-4 py-2 font-medium">{children}</th>;
}
