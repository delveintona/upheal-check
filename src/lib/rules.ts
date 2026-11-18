// 긴급(구금) 표시 규칙 — 원문에 구금을 뜻하는 표현이 있는지만 본다.
// 판단이 아니라 "확인해 보라"는 신호다. 확정(is_detained)은 실무자가 한다. (ADR-007)

const DETENTION_PATTERNS: RegExp[] = [
  /구금/,
  /보호소/,
  /보호\s*일시해제/,
  /공항.{0,20}(대기|억류|머무|갇|못\s*나)/,
  /송환\s*대기/,
  /\bdetain(ed|ee)?\b/i,
  /\bdetention\b/i,
  /\b(held|stuck|stranded)\b.{0,30}\bairport\b/i,
  /\bairport\b.{0,30}\b(held|stuck|stranded|waiting)\b/i,
  /\bimmigration\s+(center|centre|facility)\b/i,
  /\bretenu/i,
  /\bd[ée]tenu/i,
  /\bcentre de r[ée]tention\b/i,
];

export function detentionHint(rawText: string): string | null {
  for (const pattern of DETENTION_PATTERNS) {
    const m = rawText.match(pattern);
    if (m) return m[0];
  }
  return null;
}
