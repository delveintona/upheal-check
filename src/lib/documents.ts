// 인테이크에 함께 낸 서류(필수 아님) — 있다/없다만 기록한다. 서류 내용·사본은 저장하지 않는다.
// 값은 intake_tags.extra.documents(문자열 배열)에 둔다 — 스키마 변경 없음 (ADR-015).
// 항목은 "공익법센터 어필 인테이크 폼(한국어)" 구글 폼의 서류 업로드 문항 중 필수가 아닌 것(2026-10-16 확인).
// 필수 서류(난민불인정결정통지서·사유서·면접조서 등)는 넣지 않는다. 순서는 절차 단계 순.

export const DOCUMENTS = [
  { key: "application_form", label: "난민신청서" }, // 출입국에 낸 신청서 (폼: 선택)
  { key: "persecution_evidence", label: "박해 증빙 자료" }, // 체포영장·유죄 판결문 등 문서·사진 (폼: 선택)
  { key: "media_links", label: "관련 기사·영상" }, // 본인이 나온 기사·동영상 URL (폼: 선택)
  { key: "appeal_receipt", label: "이의신청 접수증·이의신청서" }, // (폼: 선택)
  { key: "judgment_1", label: "1심 판결문" }, // 3심 단계에서 선택 (1심 완료·2심 단계에서는 필수)
  { key: "judgment_2", label: "2심 판결문" }, // 3심 단계에서 선택 (2심 완료 단계에서는 필수)
  { key: "judgment_3", label: "3심 판결문" }, // (폼: 선택)
] as const;

export type DocumentKey = (typeof DOCUMENTS)[number]["key"];

export const DOCUMENT_KEYS: readonly DocumentKey[] = DOCUMENTS.map((d) => d.key);

export const DOCUMENT_LABEL = Object.fromEntries(DOCUMENTS.map((d) => [d.key, d.label])) as Record<DocumentKey, string>;

export function isDocumentKey(v: unknown): v is DocumentKey {
  return typeof v === "string" && (DOCUMENT_KEYS as readonly string[]).includes(v);
}

// 파일 이름으로 맞는 서류 항목을 찾는다 — 이름 낱말만 본다(파일 내용은 읽지 않는다). 판단은 실무자가 체크로 한다.
// 번호 없는 "판결문"처럼 어느 항목인지 알 수 없으면 null. 긴 낱말(3심)부터 먼저 본다.
const NAME_RULES: [DocumentKey, RegExp][] = [
  ["judgment_3", /(?:^|[^0-9])3심|상고심|대법원/],
  ["judgment_2", /(?:^|[^0-9])2심|항소심/],
  ["judgment_1", /(?:^|[^0-9])1심|제1심/],
  ["appeal_receipt", /이의신청/],
  ["application_form", /난민(?:인정)?신청서/],
  ["media_links", /기사|영상|동영상|링크|url/i],
  ["persecution_evidence", /증빙|영장|박해|증거|사진/],
];

export function documentOfName(name: string): DocumentKey | null {
  const n = name.replace(/\s+/g, "");
  return NAME_RULES.find(([, re]) => re.test(n))?.[0] ?? null;
}

// extra JSON에서 서류 목록을 꺼낸다. 모르는 값은 버린다.
export function documentsOf(extra: unknown): DocumentKey[] {
  const docs = (extra as { documents?: unknown } | null)?.documents;
  return Array.isArray(docs) ? docs.filter(isDocumentKey) : [];
}
