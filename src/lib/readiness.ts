// 정리 현황 — 실무자가 채워야 할 정리 항목이 얼마나 채워졌는지 센다 (ADR-051).
// 예전의 "언제·어디서·누가·무엇을·왜·서류" 여섯 칸(원문 낱말 찾기)을 대신한다: 어필은 이의신청 이후 단계 사건을 맡아
// 육하원칙보다 절차 단계·통지일·서류가 중요하다는 설문 의견(2026-11-18)을 따랐다. 칸이 비었는지만 본다 — 내용의 충분함은 판단하지 않는다.
import type { IntakeListItem } from "./types";

export const READY_LABELS = ["국가", "사유", "절차 단계", "통지일", "서류"] as const;

// READY_LABELS 순서대로 채워졌는지. docs: 함께 낸 서류로 체크한 수
export function readiness(tag: IntakeListItem["tag"], docs: number): boolean[] {
  return [!!tag?.country?.trim(), !!tag?.reason, !!tag?.procedure_stage, !!tag?.decision_notified_on, docs > 0];
}
