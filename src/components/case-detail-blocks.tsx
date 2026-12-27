"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { loadCaseDetail, type CaseDetail } from "@/app/(staff)/case-actions";
import { TagForm, WorkflowForm } from "@/app/(staff)/intakes/[id]/edit-forms";
import { InfoRequestForm, InfoRequestList } from "@/app/(staff)/intakes/[id]/info-request-panel";
import { ReceivedFiles } from "@/app/(staff)/intakes/[id]/received-files";
import { SaveStatus, UnsavedNotice } from "@/app/(staff)/intakes/[id]/save-state";
import { MISSING, SOURCE_LABEL, STATUS_LABEL } from "@/lib/labels";
import { DETAIL_BLOCK_IDS as IDS, type DetailFocus } from "@/lib/detail-focus";

// 가운데 패널의 "상세정보" — 사건 상세 화면의 오른쪽 칸(접수 정보 · 정리 항목 · 진행 상태 · 보완 요청 · 상태 변경 이력)과 같다 (ADR-023).
// 저장하면 다시 불러온다. 원문은 여기서도 고칠 수 없다. 사건이 바뀌면 패널이 key로 새로 그린다.

const SCOPE = "panel"; // 저장 안 한 변경을 사건 화면(page)과 따로 센다
const SLOW_MS = 10_000; // 이보다 오래 걸리면 알리고 다시 시도를 보인다

// 불러오기 (ADR-037, QA 4)
// - 같은 사건을 동시에 두 번 부르지 않는다. 서버 액션은 한 번에 하나씩 줄을 서서(Next.js), 개발 모드의 effect 두 번 실행·
//   보기 전환으로 같은 요청이 두 번 서면 그만큼 늦어졌다.
// - 최근에 불러온 사건은 메모리에 두고 바로 보인 뒤 새로 불러와 바꾼다(저장하지 않음, 새로 고치면 사라짐).
const inflight = new Map<string, Promise<CaseDetail | null>>();
const recent = new Map<string, CaseDetail>();
const RECENT_MAX = 6; // 가운데 패널 탭 수만큼

function fetchDetail(id: string, fresh: boolean): Promise<CaseDetail | null> {
  const pending = inflight.get(id);
  if (pending && !fresh) return pending;
  const p = loadCaseDetail(id)
    .then((d) => {
      recent.delete(id);
      if (d) recent.set(id, d);
      while (recent.size > RECENT_MAX) recent.delete(recent.keys().next().value!);
      return d;
    })
    .finally(() => {
      if (inflight.get(id) === p) inflight.delete(id);
    });
  inflight.set(id, p);
  return p;
}

export function CaseDetailBlocks({ id, focus }: { id: string; focus?: DetailFocus }) {
  const [detail, setDetail] = useState<CaseDetail | null | undefined>(() => recent.get(id));
  const [failed, setFailed] = useState(false);
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const requestRef = useRef<HTMLElement>(null);

  // 화면을 떠났거나 다시 그려졌으면 늦게 온 결과는 버린다
  const live = useRef<{ alive: boolean } | null>(null);
  const apply = useCallback((t: { alive: boolean }, p: Promise<CaseDetail | null>) => {
    p.then(
      (d) => {
        if (!t.alive) return;
        setDetail(d);
        setFailed(false);
        setSlow(false);
      },
      () => {
        if (!t.alive) return;
        setFailed(true);
        setSlow(false);
      },
    );
  }, []);

  useEffect(() => {
    const t = { alive: true };
    live.current = t;
    apply(t, fetchDetail(id, false));
    return () => {
      t.alive = false;
    };
  }, [id, apply]);

  // 저장한 뒤·다시 시도 — 보이던 내용은 그대로 두고 새로 불러와 바꾼다
  const reload = useCallback(() => {
    if (live.current) apply(live.current, fetchDetail(id, true));
  }, [id, apply]);
  const retry = () => {
    setFailed(false);
    setSlow(false);
    setAttempt((a) => a + 1);
    reload();
  };

  // 처음 불러오기가 오래 걸리면 알린다 — 먼저 보낸 요청이 늦게라도 오면 그대로 보인다
  const waiting = detail === undefined && !failed;
  useEffect(() => {
    if (!waiting) return;
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(t);
  }, [waiting, attempt]);

  // 목록의 요건·"보완 요청 쓰기"로 열었으면 보완 요청 칸까지 내려 내용 칸에 바로 쓰게 한다 (ADR-034·037).
  // focus 객체가 바뀔 때마다(다른 요건을 누름) 다시 내려간다. 고를 항목은 InfoRequestForm의 defaultItem으로.
  const loaded = !!detail;
  useEffect(() => {
    if (!loaded) return;
    if (focus?.section === "tags") {
      document.getElementById(IDS.tags)?.scrollIntoView({ block: "start" });
      return;
    }
    if (focus?.section !== "request") return;
    const block = requestRef.current;
    block?.scrollIntoView({ block: "start" });
    block?.querySelector<HTMLTextAreaElement>("textarea[name='message']")?.focus({ preventScroll: true });
  }, [focus, loaded]);

  if (detail === undefined) {
    if (failed)
      return (
        <div className="space-y-2 text-[13px]">
          <p className="text-red-700">상세정보를 불러오지 못했습니다. 연결을 확인하고 다시 시도하세요.</p>
          <RetryButton onClick={retry} />
        </div>
      );
    return (
      <div className="space-y-4">
        {slow && (
          <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
            <p>불러오는 데 오래 걸립니다.</p>
            <RetryButton onClick={retry} />
          </div>
        )}
        <DetailSkeleton />
      </div>
    );
  }
  if (detail === null) return <p className="text-[13px] text-muted">사건을 찾을 수 없습니다.</p>;

  const d = detail;
  const files = { count: d.raw_attachments.length, targetId: IDS.files, where: "접수 정보" };
  return (
    <div className="enter-fade space-y-4">
      {failed && (
        <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800">
          <p>최신 내용을 다시 불러오지 못했습니다. 보이는 내용이 예전 것일 수 있습니다.</p>
          <RetryButton onClick={retry} />
        </div>
      )}
      <UnsavedNotice
        scope={SCOPE}
        intakeId={d.id}
        targets={{ tags: IDS.tags, workflow: IDS.workflow, request: IDS.request }}
      />

      <Block id={IDS.info} title="접수 정보">
        <dl className="divide-y divide-line-soft">
          <Row label="접수일" value={d.received_at} />
          <Row label="접수 경로" value={SOURCE_LABEL[d.source]} />
          <Row label="언어" value={d.language} />
        </dl>
        <div className="border-t border-line-soft">
          <ReceivedFiles id={IDS.files} files={d.raw_attachments} />
        </div>
      </Block>

      <Block id={IDS.tags} title="정리 항목" aside={<SaveStatus scope={SCOPE} intakeId={d.id} block="tags" />}>
        <TagForm
          key={`${d.country}|${d.reason}|${d.occurred_year}|${d.procedure_stage}|${d.decision_notified_on}|${d.residence_status}|${d.residence_expires_on}|${d.documents.join(",")}`}
          intakeId={d.id}
          caseNo={d.case_no}
          country={d.country}
          reason={d.reason}
          occurredYear={d.occurred_year}
          yearMax={d.occurred_year_max}
          procedureStage={d.procedure_stage}
          decisionNotifiedOn={d.decision_notified_on}
          residenceStatus={d.residence_status}
          residenceExpiresOn={d.residence_expires_on}
          documents={d.documents}
          countries={d.countries}
          suggestion={d.suggestion}
          files={files}
          attachments={d.raw_attachments}
          scope={SCOPE}
          onSaved={reload}
        />
      </Block>

      <Block id={IDS.workflow} title="진행 상태" aside={<SaveStatus scope={SCOPE} intakeId={d.id} block="workflow" />}>
        <WorkflowForm
          key={`${d.status}|${d.assignee_id}|${d.is_detained}`}
          intakeId={d.id}
          status={d.status}
          assigneeId={d.assignee_id}
          isDetained={d.is_detained}
          staff={d.staff}
          me={d.me}
          detentionHint={d.detentionHint}
          scope={SCOPE}
          onSaved={reload}
        />
      </Block>

      <Block
        id={IDS.request}
        title="보완 요청"
        ref={requestRef}
        aside={<SaveStatus scope={SCOPE} intakeId={d.id} block="request" />}
      >
        <InfoRequestForm
          key={d.infoRequests.length}
          intakeId={d.id}
          fromApplicant={Boolean(d.applicant_id)}
          defaultItem={focus?.section === "request" ? focus.item : undefined}
          files={files}
          scope={SCOPE}
          onSaved={reload}
        />
        <div className="border-t border-line">
          <InfoRequestList requests={d.infoRequests} onSaved={reload} />
        </div>
      </Block>

      <Block id={IDS.history} title="상태 변경 이력">
        {d.history.length === 0 ? (
          <p className="px-4 py-3 text-muted">아직 변경 이력이 없습니다.</p>
        ) : (
          <ol className="divide-y divide-line-soft">
            {d.history.map((e) => (
              <li key={e.id} className="px-4 py-2.5">
                <p>
                  {e.from_status ? STATUS_LABEL[e.from_status] : "—"} → <strong>{STATUS_LABEL[e.to_status]}</strong>
                </p>
                <p className="text-xs text-muted">
                  {new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" }).format(new Date(e.changed_at))} ·{" "}
                  {e.changed_by?.name || "알 수 없음"}
                </p>
              </li>
            ))}
          </ol>
        )}
      </Block>
    </div>
  );
}

function RetryButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="h-8 rounded-lg border border-line-strong bg-white px-3.5 text-[13px] font-medium text-ink hover:bg-canvas">
      다시 시도
    </button>
  );
}

// 불러오는 동안 블록 틀을 먼저 그린다 — 글 한 줄이 블록 다섯 개로 한꺼번에 바뀌며 화면이 비어 보이던 것 (ADR-037, QA 4)
// [제목, 줄들] — "t"는 글 줄, "f"는 입력 칸 높이
const SKELETON: [string, ("t" | "f")[]][] = [
  ["접수 정보", ["t", "t", "t", "t"]],
  ["정리 항목", ["t", "f", "f", "f", "t", "t", "t"]],
  ["진행 상태", ["f", "f", "t"]],
  ["보완 요청", ["f", "f"]],
  ["상태 변경 이력", ["t", "t"]],
];
const WIDTHS = ["w-2/5", "w-3/5", "w-1/2", "w-1/3"];

function DetailSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true">
      <p role="status" className="sr-only">
        상세정보를 불러오는 중입니다.
      </p>
      {SKELETON.map(([title, lines]) => (
        <section key={title} aria-hidden className="rounded-xl border border-line bg-white">
          <h3 className="border-b border-line px-4 py-3 text-sm font-semibold text-muted">{title}</h3>
          <div className="space-y-3 p-4">
            {lines.map((k, i) =>
              k === "f" ? (
                <div key={i} className="h-9 w-full rounded-lg bg-line-soft motion-safe:animate-pulse" />
              ) : (
                <div key={i} className={`h-3 rounded bg-line-soft motion-safe:animate-pulse ${WIDTHS[i % WIDTHS.length]}`} />
              ),
            )}
          </div>
        </section>
      ))}
    </div>
  );
}

function Block({
  id,
  title,
  aside,
  children,
  ref,
}: {
  id: string;
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
  ref?: React.Ref<HTMLElement>;
}) {
  return (
    <section id={id} ref={ref} aria-labelledby={`${id}-title`} className="scroll-mt-4 rounded-xl border border-line bg-white">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line px-4 py-3">
        <h3 id={`${id}-title`} className="text-sm font-semibold">
          {title}
        </h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Row({ label, value }: { label: string; value?: string | null }) {
  const empty = !value || !value.trim();
  return (
    <div className="flex gap-4 px-4 py-2.5">
      <dt className="w-20 shrink-0 text-muted">{label}</dt>
      <dd className={empty ? "text-muted" : ""}>{empty ? MISSING : value}</dd>
    </div>
  );
}
