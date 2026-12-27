// 난민인정 절차 단계와 기한 계산 (ADR-051). 칸에 적힌 날짜를 더하고 빼기만 한다 — 판단·요약 없음.
// 값은 intake_tags.procedure_stage·decision_notified_on·residence_expires_on (마이그레이션 20261124000000).

export const STAGES = ["initial", "appeal", "suit", "reapply", "other"] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABEL: Record<Stage, string> = {
  initial: "최초 난민신청",
  appeal: "이의신청",
  suit: "불인정결정취소소송",
  reapply: "난민 재신청",
  other: "기타",
};

export function isStage(v: unknown): v is Stage {
  return typeof v === "string" && (STAGES as readonly string[]).includes(v);
}

// 최초 결과 통지일로부터 이의신청을 낼 수 있는 날수. 어필 실무자께 확인받은 값으로 맞춘다 (todo.md).
export const APPEAL_DAYS = 30;
// 이 날수 안으로 남으면 "임박"
export const SOON_DAYS = 14;

const utc = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
export const dayDiff = (from: string, to: string) => Math.round((utc(to) - utc(from)) / 86400000);

export function addDays(day: string, n: number) {
  return new Date(utc(day) + n * 86400000).toISOString().slice(0, 10);
}

export type Deadline = { kind: "이의신청" | "체류 만료"; dueOn: string; left: number }; // left: 남은 날수, 음수면 지난 날수

// 사건의 기한들 중 가장 가까운 것. 이의신청 기한은 "최초 난민신청" 단계(또는 단계 미입력)에서 통지일이 있을 때만 센다.
export function nearestDeadline(
  tag: { procedure_stage?: Stage | null; decision_notified_on?: string | null; residence_expires_on?: string | null } | null,
  today: string,
): Deadline | null {
  if (!tag) return null;
  const list: Deadline[] = [];
  const stage = tag.procedure_stage ?? null;
  if (tag.decision_notified_on && (stage === null || stage === "initial")) {
    const dueOn = addDays(tag.decision_notified_on, APPEAL_DAYS);
    list.push({ kind: "이의신청", dueOn, left: dayDiff(today, dueOn) });
  }
  if (tag.residence_expires_on) {
    list.push({ kind: "체류 만료", dueOn: tag.residence_expires_on, left: dayDiff(today, tag.residence_expires_on) });
  }
  return list.sort((a, b) => a.left - b.left)[0] ?? null;
}

export function deadlineText(d: Deadline) {
  return d.left < 0 ? `${d.kind} ${-d.left}일 지남` : d.left === 0 ? `${d.kind} 오늘까지` : `${d.kind} D-${d.left}`;
}
