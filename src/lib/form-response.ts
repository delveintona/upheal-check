import { QUESTIONS, QUESTION_BY_ID, type Question } from "./intake-schema";

// 인테이크 응답 한 건을 문항 ID에 연결한다 (ADR-063). 읽기만 하고 값은 고치지 않는다(번역·요약·공백 정리도 하지 않는다).
// 입력은 둘 중 하나:
//   formRow  — 시트 한 줄을 열 순서 그대로 담은 배열 [{h: 열 제목, v: 값}]. 빈 칸도 들어 있어 제목이 같은 열도 가려진다.
//   rawText  — 지금 원문 형식("열 제목: 값" 줄, 빈 값은 빠짐). 빈 칸이 빠져 있어, 제목이 같은 문항(Q17/Q18)은 어느 쪽인지 알 수 없다.

export type FormRow = { h: string; v: string }[];

const norm = (t: string) => t.replace(/[*＊]/g, "").replace(/\s+/g, "").toLowerCase();

export type Mapped = {
  answers: Map<string, string>; // 문항 ID → 값 (빈 값은 넣지 않는다)
  unmatched: { h: string; v: string }[]; // 어느 문항에도 맞지 않는 열 — "미분류 항목"으로 보인다
  ambiguous: Set<string>; // 열 순서를 알 수 없어 Q17/Q18처럼 바뀔 수 있는 문항
  missingColumns: string[]; // 설정에는 있는데 열에서 못 찾은 문항 ID (원문 형식이면 비워 둔 문항일 수 있어 오류로 세지 않는다)
  source: "form_row" | "raw_text";
};

// 열 제목 하나가 가리키는 문항 — 제목이 이 문항 제목으로 시작하는 것 중 가장 긴 제목, 같은 제목이면 아직 안 쓴 첫 문항
function pick(header: string, used: Set<string>): Question | null {
  const h = norm(header);
  let best: Question | null = null;
  for (const qn of QUESTIONS) {
    if (used.has(qn.id)) continue;
    const t = norm(qn.title);
    if (!h.startsWith(t)) continue;
    if (!best || t.length > norm(best.title).length) best = qn;
  }
  return best;
}

// 제목이 같은 문항 묶음 (Q17/Q18, 소송의 같은 제목들)
const DUP_TITLES = (() => {
  const count = new Map<string, number>();
  for (const x of QUESTIONS) count.set(norm(x.title), (count.get(norm(x.title)) ?? 0) + 1);
  return new Set([...count].filter(([, n]) => n > 1).map(([t]) => t));
})();

export function mapFormRow(row: FormRow): Mapped {
  const used = new Set<string>();
  const answers = new Map<string, string>();
  const unmatched: Mapped["unmatched"] = [];
  for (const { h, v } of row) {
    const qn = pick(h, used);
    if (!qn) {
      if (v.trim() !== "") unmatched.push({ h, v });
      continue;
    }
    used.add(qn.id);
    if (v.trim() !== "") answers.set(qn.id, v);
  }
  const missingColumns = QUESTIONS.filter((x) => !used.has(x.id)).map((x) => x.id);
  return { answers, unmatched, ambiguous: new Set(), missingColumns, source: "form_row" };
}

// "열 제목: 값" 줄 형식의 원문 — 줄이 열 제목으로 시작하면 새 칸, 아니면 앞 칸의 이어지는 줄(여러 줄 답변)
export function mapRawText(raw: string): Mapped {
  const lines = raw.split("\n");
  const row: FormRow = [];
  let open = false; // 앞 칸에 이어 붙일 수 있는가 — 파일 머리줄([1/2 이름])을 만나면 닫는다
  for (const line of lines) {
    if (/^\[\d+\s*\/\s*\d+\s+.+\]$/.test(line.trim())) {
      open = false;
      continue;
    }
    const i = line.indexOf(": ");
    const head = i > 0 ? line.slice(0, i) : line.endsWith(":") ? line.slice(0, -1) : "";
    const isHead = head !== "" && QUESTIONS.some((x) => norm(head).startsWith(norm(x.title)));
    if (isHead) {
      row.push({ h: head, v: i > 0 ? line.slice(i + 2) : "" });
      open = true;
    } else if (open && row.length > 0) row[row.length - 1].v += "\n" + line;
  }
  const mapped = mapFormRow(row);
  // 빈 칸이 빠진 원문이라 같은 제목의 문항은 몇 번째 열인지 알 수 없다
  const ambiguous = new Set<string>();
  for (const id of mapped.answers.keys()) {
    const qn = QUESTION_BY_ID.get(id)!;
    if (DUP_TITLES.has(norm(qn.title))) ambiguous.add(id);
  }
  return { ...mapped, ambiguous, source: "raw_text" };
}

// ---- 분기 -------------------------------------------------------------------------------

const yes = (v: string | undefined) => !!v && /^\s*(예|네)(?![가-힣])|^\s*yes\b/i.test(v);
const no = (v: string | undefined) => !!v && /^\s*(아니|no\b)/i.test(v);
const isFirst = (v: string | undefined) => (v ? (/처음/.test(v) ? true : /재신청|거부/.test(v) ? false : null) : null);

export type ItemState = "answered" | "none" | "na" | "check";
// answered: 값 있음 · none: 응답 없음 · na: 분기상 해당 없음(확실할 때만) · check: 분기와 맞지 않는데 값이 있음

// 분기 설정(폼의 이동 설정 해석). null = 알 수 없음(위 문항이 비어 있어 어느 쪽인지 모름)
function reach(a: Map<string, string>) {
  const g = (id: string) => a.get(id);
  const first = isFirst(g("Q25")); // 처음 신청이면 true, 재신청이면 false
  const reapplied = no(g("Q69")) ? false : yes(g("Q69")) ? true : /접수/.test(g("Q69") ?? "") && !/않|안|미/.test(g("Q69") ?? "") ? true : null;
  const applyPath: boolean | null = first === true ? true : first === false ? reapplied : null; // Q27–Q33에 오는가
  const pastPath: boolean | null = first === null ? null : !first; // Q61–Q69에 오는가
  const q33 = yes(g("Q33")) ? true : no(g("Q33")) ? false : null;
  const appealPath = applyPath === true ? q33 : applyPath === false ? false : null; // Q35–Q36
  const q36 = yes(g("Q36")) ? true : no(g("Q36")) ? false : null;
  const decidedPath = appealPath === true ? q36 : appealPath === false ? false : null; // Q38–Q41
  const q41 = g("Q41");
  const stage = !q41 ? null : /미제기/.test(q41) ? 0 : /3심/.test(q41) ? 3 : /2심/.test(q41) ? 2 : /1심/.test(q41) ? 1 : null;
  const suit = (n: 1 | 2 | 3): boolean | null => (decidedPath === true ? (stage === null ? null : stage === n) : decidedPath === false ? false : null);
  const verdict = (id: string, n: 1 | 2 | 3): boolean | null => {
    const s = suit(n);
    if (s !== true) return s;
    return yes(g(id)) ? true : no(g(id)) ? false : null;
  };
  return { applyPath, pastPath, appealPath, decidedPath, suit, verdict };
}

// 문항이 지금 응답 경로에 오는가: true 온다 · false 오지 않는다(확실) · null 알 수 없다
export function onPath(id: string, a: Map<string, string>): boolean | null {
  const n = Number(id.slice(1));
  const r = reach(a);
  if (n <= 15 || (n >= 17 && n <= 25)) return true;
  if (n >= 27 && n <= 33) return r.applyPath;
  if (n === 35 || n === 36) return r.appealPath;
  if (n >= 38 && n <= 41) return r.decidedPath;
  if (n === 43 || n === 44) return r.suit(1);
  if (n === 46) return r.verdict("Q44", 1);
  if (n >= 48 && n <= 50) return r.suit(2);
  if (n === 52) return r.verdict("Q50", 2);
  if (n >= 54 && n <= 57) return r.suit(3);
  if (n === 59) return r.verdict("Q57", 3);
  if (n >= 61 && n <= 69) return r.pastPath;
  return true; // Q71 이후는 모두 지난다
}

export function stateOf(id: string, a: Map<string, string>): ItemState {
  const has = a.has(id);
  const path = onPath(id, a);
  if (has) return path === false ? "check" : "answered";
  return path === false ? "na" : "none";
}

// Q14와 Q25는 같은 내용을 묻는다 — 둘 다 답했는데 서로 다르면 확인 필요
export function stageMismatch(a: Map<string, string>): boolean {
  const x = isFirst(a.get("Q14"));
  const y = isFirst(a.get("Q25"));
  return x !== null && y !== null && x !== y;
}

export const consentState = (a: Map<string, string>): "yes" | "no" | "empty" => (yes(a.get("Q73")) ? "yes" : a.get("Q73") ? "no" : "empty");

// 파일 문항 값 → 링크 목록. 쉼표로 이어진 주소만 나누고(주소 앞의 쉼표), 그 밖의 글자는 그대로 둔다. http/https만 링크가 된다.
export function splitFiles(v: string): { text: string; url: string | null }[] {
  return v
    .split(/,\s*(?=https?:\/\/)/i)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => ({ text: p, url: /^https?:\/\/\S+$/i.test(p) ? p : null }));
}

export function maskValue(id: string, v: string): string {
  if (id === "Q08") return v.replace(/^(.).*(@.*)$/, "$1•••$2");
  if (id === "Q07") return v.replace(/\d(?=(?:\D*\d){4})/g, "•");
  if (id === "Q03") return v.replace(/\d/g, "•");
  return v;
}
