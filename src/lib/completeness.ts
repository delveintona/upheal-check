// 첨삭형 피드백 — 빈칸·구체성 부족만 짚는다. 문장을 고치거나 대신 써 주지 않는다. (cps.md 방어 논리)
// 서버(제출 전 검사)와 브라우저(작성 중 실시간 표시)가 같은 규칙을 쓴다.

export const ANSWER_FIELDS = ["country", "when", "where", "who", "what", "why", "needs"] as const;
export type AnswerField = (typeof ANSWER_FIELDS)[number];

export type Answers = Partial<Record<AnswerField, string>> & {
  reason?: string;
  language?: string;
  location?: "detained" | "other" | "";
};

export type Gap = { field: AnswerField; ko: string; en: string; severity: "missing" | "vague" };

const DATE_HINT =
  /\d|년|월|일|봄|여름|가을|겨울|작년|지난|어제|오늘|초순|중순|하순|year|month|day|week|spring|summer|autumn|fall|winter|january|february|march|april|may|june|july|august|september|october|november|december/i;

function blank(v?: string) {
  return !v || v.trim() === "";
}

function len(v?: string) {
  return v ? [...v.trim()].length : 0;
}

export function findGaps(a: Answers): Gap[] {
  const gaps: Gap[] = [];
  const missing = (field: AnswerField, ko: string, en: string) =>
    gaps.push({ field, ko, en, severity: "missing" });
  const vague = (field: AnswerField, ko: string, en: string) => gaps.push({ field, ko, en, severity: "vague" });

  if (blank(a.country)) missing("country", "출신국이 비어 있습니다.", "Country of origin is empty.");

  if (blank(a.when)) missing("when", "언제 일어난 일인지 비어 있습니다.", "When it happened is empty.");
  else if (!DATE_HINT.test(a.when!))
    vague("when", "날짜가 없습니다. 연도·월이나 계절이라도 적어 주세요.", "No date. Add at least a year, month or season.");

  if (blank(a.where)) missing("where", "어디서 일어난 일인지 비어 있습니다.", "Where it happened is empty.");
  else if (len(a.where) < 4)
    vague("where", "장소가 짧습니다. 도시·마을·건물 등을 적어 주세요.", "Place is short. Add the city, town or building.");

  if (blank(a.who)) missing("who", "누가 위협하거나 해쳤는지 비어 있습니다.", "Who threatened or harmed you is empty.");

  if (blank(a.what)) missing("what", "무슨 일이 있었는지 비어 있습니다.", "What happened is empty.");
  else if (len(a.what) < 80)
    vague(
      "what",
      "무슨 일이 있었는지 조금 더 자세히 적어 주세요. (무엇을 당했는지, 몇 번이었는지)",
      "Please describe what happened in more detail (what was done, how many times).",
    );

  if (blank(a.why)) missing("why", "왜 돌아갈 수 없는지 비어 있습니다.", "Why you cannot return is empty.");
  else if (len(a.why) < 20)
    vague("why", "돌아가면 어떤 일이 생길지 조금 더 적어 주세요.", "Add what would happen if you returned.");

  return gaps;
}

export function readAnswers(source: FormData | Record<string, unknown>): Answers {
  const get = (k: string) => {
    const v = source instanceof FormData ? source.get(k) : source[k];
    return typeof v === "string" ? v : "";
  };
  const location = get("location");
  return {
    ...Object.fromEntries(ANSWER_FIELDS.map((f) => [f, get(f)])),
    reason: get("reason"),
    language: get("language"),
    location: location === "detained" || location === "other" ? location : "",
  };
}
