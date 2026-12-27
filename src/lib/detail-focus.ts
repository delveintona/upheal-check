import type { InfoItem } from "./types";

// 가운데 패널 "상세정보"를 열 때 어디로 내려갈지 (ADR-034).
// 목록의 충족/불충족 요건(언제·어디서·누가·무엇을·왜·서류)을 누르면 보완 요청 칸으로 내려가고 그 항목을 골라 둔다.
export type DetailFocus = { section: "request"; item?: InfoItem } | { section: "tags" } | { section: "hint" } | { section: "evidence"; quote: string }; // evidence: AI 요약의 근거 구절 — 원본에서 그 자리로 // hint: 목록의 "구금 확인"을 누르면 원본에서 그 표현 위치로 // tags: 목록의 "빠진 정보"를 누르면 정리 항목 칸으로 (ADR-051)

// 정리 상태 6칸(ITEM_LABELS 순서: 언제·어디서·누가·무엇을·왜·서류) → 보완 요청 항목
export const CELL_ITEMS: InfoItem[] = ["when", "where", "who", "what", "why", "documents"];

// 가운데 패널 상세정보의 블록 id — 바뀌지 않는다 (ADR-037). 사건 화면은 따로(case-…, 보완 요청은 예전 그대로 info-request).
export const DETAIL_BLOCK_IDS = {
  info: "detail-info",
  files: "detail-files", // 접수 정보 안의 "함께 받은 파일" 목록
  tags: "detail-tags",
  workflow: "detail-workflow",
  request: "detail-request",
  history: "detail-history",
} as const;
