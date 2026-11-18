import "server-only";

// 화면에 보일 실패 문장 (ADR-030). DB·네트워크 오류 원문은 서버 기록에만 남기고,
// 실무자에게는 무엇이 안 됐는지와 어떻게 하면 되는지만 보여 준다. 원문에 개인정보가 섞일 수 있어 화면에 내지 않는다.
// doing: "정리 항목을 저장"처럼 '-하지 못했습니다' 앞에 올 말.
// 배정 권한 트리거(guard_assignment, ADR-041)가 거절했는가 — 그 경우는 DB가 낸 말이 곧 안내라, 뭉뚱그린 실패 문장 대신
// 뜻을 그대로 보여 준다. 사건 내용이 들어가지 않는 정해진 문장만 돌려준다.
export function assignmentDenied(e: unknown): string | null {
  const text = e instanceof Error ? e.message : String(e);
  if (text.includes("관리자만")) return "다른 사람의 배정은 관리자만 바꿀 수 있습니다.";
  if (text.includes("같은 단체")) return "담당자는 같은 단체의 실무자여야 합니다.";
  return null;
}

export function failMessage(doing: string, e: unknown) {
  console.error(`[${doing}]`, e);
  return `${doing}하지 못했습니다. 잠시 뒤 다시 시도하고, 계속되면 관리자에게 알려 주세요.`;
}
