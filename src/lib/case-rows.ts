import "server-only";
import { itemsPresent } from "./classify";
import { documentsOf } from "./documents";
import { REASON_LABEL, todayInSeoul } from "./labels";
import { nearestDeadline, type Deadline, type Stage } from "./procedure";
import { readiness } from "./readiness";
import { detentionHint } from "./rules";
import { templateLineSets, withoutTemplate } from "./raw-structure";
import type { IntakeListItem, Reason, Status } from "./types";

// 사건 목록·옆 패널(case-board.tsx)에 넘기는 한 줄 데이터. 계산은 서버에서 끝내고 브라우저는 걸러 보기만 한다 (ADR-021).
export type CaseRow = {
  id: string;
  case_no: string;
  received_at: string | null;
  closed_at: string | null;
  status: Status;
  detained: boolean; // 실무자가 확정한 구금
  detentionHint: string | null; // 원문 구금 낱말 (확정 아님)
  country: string | null;
  reason: Reason | null;
  reasonLabel: string | null;
  language: string | null;
  assigneeId: string | null;
  assignee: string | null;
  raw_text: string;
  cells: boolean[]; // 언제·어디서·누가·무엇을·왜·서류 (원문 낱말 찾기 — 보완 요청 항목 고르기에 쓴다)
  hasDocs: boolean;
  ready: boolean[]; // 정리 현황: READY_LABELS 순서 — 국가·사유·절차 단계·통지일·서류 (ADR-051)
  stage: Stage | null;
  deadline: Deadline | null; // 가장 가까운 기한(이의신청·체류 만료)
  openRequests: number; // 열린 보완 요청 수 — 상태와 따로 배지로 보인다
};

export function toCaseRows(
  intakes: IntakeListItem[],
  closed: Map<string, string> = new Map(),
  openCounts: Map<string, number> = new Map(),
  corpus: IntakeListItem[] = intakes, // 서식 글을 가려내는 기준 — 같은 서식을 쓴 모든 사건 (일부만 넘기는 화면에서도 전체를 준다)
): CaseRow[] {
  const today = todayInSeoul();
  // 서식 안의 질문에도 "구금"이 들어 있다 — 낱말을 찾을 때는 같은 서식의 다른 사건에도 똑같이 있는 줄을 빼고 찾는다 (ADR-058)
  let sets: ReturnType<typeof templateLineSets> | null = null;
  const hintOf = (raw: string) => {
    if (!detentionHint(raw)) return null;
    sets ??= templateLineSets(corpus.map((c) => c.raw_text ?? ""));
    return detentionHint(withoutTemplate(raw, sets));
  };
  return intakes.map((i) => {
    const raw = i.raw_text ?? "";
    const docs = documentsOf(i.tag?.extra).length;
    const cells = itemsPresent(raw, docs);
    return {
      id: i.id,
      case_no: i.case_no,
      received_at: i.received_at,
      closed_at: i.status === "closed" ? (closed.get(i.id) ?? null) : null,
      status: i.status,
      detained: i.is_detained,
      detentionHint: hintOf(raw),
      country: i.tag?.country ?? null,
      reason: i.tag?.reason ?? null,
      reasonLabel: i.tag?.reason ? REASON_LABEL[i.tag.reason] : null,
      language: i.language,
      assigneeId: i.assignee_id ?? null,
      assignee: i.assignee?.name ?? null,
      raw_text: raw,
      cells,
      hasDocs: cells[5],
      ready: readiness(i.tag, docs),
      stage: i.tag?.procedure_stage ?? null,
      deadline: i.status === "closed" ? null : nearestDeadline(i.tag, today),
      openRequests: openCounts.get(i.id) ?? 0,
    };
  });
}
