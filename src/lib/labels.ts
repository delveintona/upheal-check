import type { InfoItem, Reason, Source, Status } from "./types";

export const STATUS_LABEL: Record<Status, string> = {
  new: "신규",
  reviewing: "검토 중",
  needs_info: "보완 요청",
  in_progress: "진행 중",
  closed: "종결",
};

export const REASON_LABEL: Record<Reason, string> = {
  war: "전쟁",
  disaster: "재난",
  political: "정치",
  religion: "종교",
  other: "기타",
};

export const SOURCE_LABEL: Record<Source, string> = {
  mail: "메일",
  form: "인테이크 폼",
  other: "기타",
};

export const MISSING = "미입력";

export function orMissing(value: string | null | undefined) {
  return value && value.trim() ? value : MISSING;
}

// 서버 시간대와 무관하게 한국 날짜(YYYY-MM-DD).
export function todayInSeoul() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
}


// 화면 글에 괄호 덧말을 쓰지 않는다 (ADR-037) — 예전 "날짜 (언제)"처럼 붙이던 말은 뺐다.
export const INFO_ITEM_LABEL: Record<InfoItem, { ko: string; en: string }> = {
  when: { ko: "날짜", en: "Date" },
  where: { ko: "장소", en: "Place" },
  who: { ko: "가해자", en: "Perpetrator" },
  what: { ko: "구체적인 피해", en: "What happened" },
  why: { ko: "돌아갈 수 없는 이유", en: "Why you cannot return" },
  documents: { ko: "증빙 서류", en: "Supporting documents" },
  other: { ko: "기타", en: "Other" },
};

// 신청자에게 보여 줄 상태 — 내부 단계명을 그대로 노출하지 않는다.
export const APPLICANT_STATUS_LABEL: Record<Status, { ko: string; en: string }> = {
  new: { ko: "접수됨", en: "Received" },
  reviewing: { ko: "검토 중", en: "Under review" },
  needs_info: { ko: "추가 정보 필요", en: "More information needed" },
  in_progress: { ko: "지원 진행 중", en: "Support in progress" },
  closed: { ko: "종결", en: "Closed" },
};
