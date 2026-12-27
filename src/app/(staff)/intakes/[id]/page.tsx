import { PageLoading } from "@/components/page-loading";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireStaff } from "@/lib/dal";
import { closedDates, getIntake, getStatusHistory, listCountries, listIntakes, listStaff } from "@/lib/intakes";
import { toCaseRows } from "@/lib/case-rows";
import { listInfoRequests, openRequestCounts } from "@/lib/info-requests";
import { MISSING, SOURCE_LABEL, STATUS_LABEL } from "@/lib/labels";
import { occurredYearMax } from "@/lib/occurred-year";
import { detentionHint } from "@/lib/rules";
import { classify } from "@/lib/classify";
import type { StatusHistoryEntry } from "@/lib/types";
import { StatusBadge } from "@/components/status-badge";
import { UrgencyBadge } from "@/components/urgency-badge";
import { documentsOf } from "@/lib/documents";
import { RecordView } from "@/components/record-view";
import { BackLink } from "@/components/back-link";
import { RelatedCasesSection } from "@/components/related-cases-section";
import { TagForm, WorkflowForm } from "./edit-forms";
import { InfoRequestForm, InfoRequestList } from "./info-request-panel";
import { attachmentsOf } from "./attachments";
import { ReceivedFiles } from "./received-files";
import { SaveStatus, UnsavedNotice } from "./save-state";

// 저장 안 한 변경을 가운데 패널(panel)과 따로 센다. 블록 id는 패널(detail-…)과 겹치지 않게 (ADR-037)
const SCOPE = "page";
const PAGE_IDS = {
  info: "case-info",
  files: "case-files",
  tags: "case-tags",
  workflow: "case-workflow",
  request: "info-request",
  history: "case-history",
} as const;

export default function IntakePage({ params }: PageProps<"/intakes/[id]">) {
  return (
    <div className="space-y-4 p-6">
      <BackLink />
      <Suspense fallback={<PageLoading variant="form" />}>
        <IntakeContent params={params} />
      </Suspense>
    </div>
  );
}

async function IntakeContent({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireStaff();
  const { id } = await params;
  const intake = await getIntake(id);
  if (!intake) notFound();

  const [history, staff, countries, all, closed, infoRequests, openCounts] = await Promise.all([
    getStatusHistory(intake.id),
    listStaff(),
    listCountries(),
    listIntakes(),
    closedDates(),
    listInfoRequests(intake.id),
    openRequestCounts(),
  ]);
  // 관련 사건은 가운데 패널과 같은 기준으로 브라우저에서 고른다 (ADR-029)
  const rows = toCaseRows(all, closed, openCounts);
  const self = rows.find((r) => r.id === intake.id);
  const hint = detentionHint(intake.raw_text);
  const suggestion = classify(intake.raw_text, countries);
  const files = attachmentsOf(intake.raw_attachments);
  const filesRef = { count: files.length, targetId: PAGE_IDS.files, where: "원문 아래" };

  return (
    <>
      <RecordView intakeId={intake.id} />
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold text-ink">{intake.case_no}</h1>
        <StatusBadge status={intake.status} />
        <UrgencyBadge isDetained={intake.is_detained} rawText={intake.raw_text} />
        {intake.applicant_id && (
          <span className="rounded border border-gray-300 px-1.5 py-0.5 text-xs text-muted">신청자 직접 제출</span>
        )}
      </div>

      {/* 원문과 정리 항목을 섞지 않는다 (brd.md 기능 4) */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4">
          <section aria-labelledby="raw-heading" className="rounded-xl border border-line bg-white">
            <header className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 id="raw-heading" className="font-medium">
                원문
              </h2>
              <span className="text-xs text-muted">받은 그대로 · 수정·요약·번역하지 않음</span>
            </header>
            <pre
              data-testid="raw-text"
              className="max-h-[70vh] overflow-auto whitespace-pre-wrap break-words p-4 font-sans leading-relaxed"
            >
              {intake.raw_text}
            </pre>
            {/* 함께 받은 파일 — 드라이브 파일은 열 수 있다 (ADR-037) */}
            {files.length > 0 && (
              <div className="border-t border-line">
                <ReceivedFiles id={PAGE_IDS.files} files={files} />
              </div>
            )}
          </section>

          {self && <RelatedCasesSection row={self} rows={rows} />}
        </div>

        <aside className="h-fit space-y-4">
          {/* 블록마다 저장 버튼이 따로라 저장 안 한 블록을 위에 모아 알린다 (ADR-037) */}
          <UnsavedNotice
            scope={SCOPE}
            intakeId={intake.id}
            targets={{ tags: PAGE_IDS.tags, workflow: PAGE_IDS.workflow, request: PAGE_IDS.request }}
          />

          <Panel id={PAGE_IDS.info} title="접수 정보">
            <dl className="divide-y divide-line-soft">
              <Row label="접수일" value={intake.received_at} />
              <Row label="접수 경로" value={SOURCE_LABEL[intake.source]} />
              <Row label="언어" value={intake.language} />
            </dl>
            {!intake.language && suggestion.language && (
              <p className="border-t border-line-soft px-4 py-2 text-xs text-amber-700">
                원문 글자로 보면 {suggestion.language.value} · {suggestion.language.evidence}
              </p>
            )}
          </Panel>

          <Panel id={PAGE_IDS.tags} title="정리 항목" aside={<SaveStatus scope={SCOPE} intakeId={intake.id} block="tags" />}>
            <TagForm
              key={`${intake.tag?.country}|${intake.tag?.reason}|${intake.tag?.occurred_year}|${intake.tag?.procedure_stage}|${intake.tag?.decision_notified_on}|${intake.tag?.residence_status}|${intake.tag?.residence_expires_on}|${documentsOf(intake.tag?.extra).join(",")}`}
              intakeId={intake.id}
              caseNo={intake.case_no}
              country={intake.tag?.country ?? null}
              reason={intake.tag?.reason ?? null}
              occurredYear={intake.tag?.occurred_year ?? null}
              yearMax={occurredYearMax()}
              procedureStage={intake.tag?.procedure_stage ?? null}
              decisionNotifiedOn={intake.tag?.decision_notified_on ?? null}
              residenceStatus={intake.tag?.residence_status ?? null}
              residenceExpiresOn={intake.tag?.residence_expires_on ?? null}
              documents={documentsOf(intake.tag?.extra)}
              countries={countries}
              suggestion={suggestion}
              files={filesRef}
              attachments={files}
              scope={SCOPE}
            />
          </Panel>

          <Panel id={PAGE_IDS.workflow} title="진행 상태" aside={<SaveStatus scope={SCOPE} intakeId={intake.id} block="workflow" />}>
            <WorkflowForm
              key={`${intake.status}|${intake.assignee_id}|${intake.is_detained}`}
              intakeId={intake.id}
              status={intake.status}
              assigneeId={intake.assignee_id}
              isDetained={intake.is_detained}
              staff={staff}
              me={{ id: user.id, isAdmin: user.isAdmin }}
              detentionHint={hint}
              scope={SCOPE}
            />
          </Panel>

          {/* id="info-request"는 보완 요청 화면의 링크(#info-request)가 쓴다 */}
          <Panel id={PAGE_IDS.request} title="보완 요청" aside={<SaveStatus scope={SCOPE} intakeId={intake.id} block="request" />}>
            <InfoRequestForm intakeId={intake.id} fromApplicant={Boolean(intake.applicant_id)} files={filesRef} scope={SCOPE} />
            <div className="border-t border-line">
              <InfoRequestList requests={infoRequests} />
            </div>
          </Panel>

          <Panel id={PAGE_IDS.history} title="상태 변경 이력">
            <History entries={history} />
          </Panel>
        </aside>
      </div>
    </>
  );
}

function History({ entries }: { entries: StatusHistoryEntry[] }) {
  if (entries.length === 0) return <p className="px-4 py-3 text-muted">아직 변경 이력이 없습니다.</p>;
  return (
    <ol className="divide-y divide-line-soft">
      {entries.map((e) => (
        <li key={e.id} className="px-4 py-2.5">
          <p>
            {e.from_status ? STATUS_LABEL[e.from_status] : "—"} → <strong>{STATUS_LABEL[e.to_status]}</strong>
          </p>
          <p className="text-xs text-muted">
            {formatDateTime(e.changed_at)} · {e.changed_by?.name || "알 수 없음"}
          </p>
        </li>
      ))}
    </ol>
  );
}

function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(iso));
}

function Panel({ id, title, aside, children }: { id: string; title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-4 rounded-xl border border-line bg-white">
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line px-4 py-3">
        <h2 id={`${id}-title`} className="font-medium">
          {title}
        </h2>
        {aside}
      </header>
      {children}
    </section>
  );
}

function Row({ label, value, fallback = MISSING }: { label: string; value?: string | null; fallback?: string }) {
  const empty = !value || !value.trim();
  return (
    <div className="flex gap-4 px-4 py-2.5">
      <dt className="w-20 shrink-0 text-muted">{label}</dt>
      <dd className={empty ? "text-gray-400" : ""}>{empty ? fallback : value}</dd>
    </div>
  );
}
