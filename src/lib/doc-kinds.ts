// 가져올 서식 종류 — 드라이브에서는 한글(hwp·hwpx)의 아래 4종만 가져온다 (ADR-042).
// 나머지(스캔본·사진·다른 서식)는 흐려서 읽지 못하므로 목록에서 뺀다. 이름·본문 낱말만 보며 판단·요약은 하지 않는다.

export const DOC_KINDS = ["complaint", "application", "interview", "rejection"] as const;
export type DocKind = (typeof DOC_KINDS)[number];

export const DOC_KIND_LABELS: Record<DocKind, string> = {
  complaint: "표준 소장 서식",
  application: "표준 난민인정신청서 서식",
  interview: "난민면담조서",
  rejection: "난민불인정결정통지서",
};

// 띄어쓰기가 달라도 같게 보도록 공백을 지우고 비교한다. "불인정"이 "인정"보다 먼저 걸리게 순서를 지킨다.
const PATTERNS: [DocKind, RegExp][] = [
  ["rejection", /난민불인정(결정)?통지서|난민불인정결정/],
  ["interview", /난민면담조서|면담조서/],
  ["complaint", /소장(서식)?/],
  ["application", /난민인정신청서|난민인정신청/],
];

const strip = (s: string) => s.normalize("NFC").replace(/[\s_\-.()[\]]/g, "");

export function isHangulFile(name: string): boolean {
  return /\.(hwp|hwpx)$/i.test(name);
}

// 파일 이름으로 종류를 어림한다 (없으면 null)
export function docKindOfName(name: string): DocKind | null {
  const n = strip(name.replace(/\.(hwp|hwpx)$/i, ""));
  return PATTERNS.find(([, re]) => re.test(n))?.[0] ?? null;
}

// 본문 앞부분(제목)으로 종류를 어림한다 — 이름에 서식 이름이 없을 때 쓴다 (없으면 null)
export function docKindOfText(text: string): DocKind | null {
  const head = strip(text.slice(0, 600));
  return PATTERNS.find(([, re]) => re.test(head))?.[0] ?? null;
}
