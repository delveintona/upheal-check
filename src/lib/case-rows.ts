import "server-only";
import { itemsPresent } from "./classify";
import { documentsOf } from "./documents";
import { REASON_LABEL } from "./labels";
import { detentionHint } from "./rules";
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
  cells: boolean[]; // 언제·어디서·누가·무엇을·왜·서류
  hasDocs: boolean;
};

export function toCaseRows(intakes: IntakeListItem[], closed: Map<string, string> = new Map()): CaseRow[] {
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
      detentionHint: detentionHint(raw),
      country: i.tag?.country ?? null,
      reason: i.tag?.reason ?? null,
      reasonLabel: i.tag?.reason ? REASON_LABEL[i.tag.reason] : null,
      language: i.language,
      assigneeId: i.assignee_id ?? null,
      assignee: i.assignee?.name ?? null,
      raw_text: raw,
      cells,
      hasDocs: cells[5],
    };
  });
}
