// 원문을 사람이 훑어보기 좋게 나눈다 — 보이는 모양만 바꾸고 글자는 하나도 고치거나 빼지 않는다 (CLAUDE.md: 원문 수정·요약·번역 금지).
//
// 한글(hwp) 표준 서식은 글자만 긁으면 "서식에 인쇄된 글(질문·안내·영문 번역·표 머리)"과 "신청인이 적은 글"이 한 줄글로 섞인다.
// 줄의 모양으로 둘을 가르려던 첫 방식(2026-11-24)은 표 부분에서 자꾸 틀렸다. 그래서 짐작하지 않고 비교한다 (ADR-056):
//   같은 서식으로 쓴 다른 사건의 원문에도 똑같이 있는 줄 = 서식에 인쇄된 글(회색)
//   이 사건에만 있는 줄                                    = 적어 넣은 글(검정)
//   비교할 사건이 없으면                                    = 가르지 않고 그대로(보통 글씨) — 틀린 구분을 보이지 않는다
// 모양만으로 확실한 것만 따로 둔다: 파일 머리줄, 번호 붙은 큰 제목, 쪽 구분, "[V] 남 [ ] 여" 고르기 줄.
// 이 나눔은 화면에서만 쓰고 저장하지 않는다. AI 요약·판단이 아니라 줄이 같은지만 본다.

export type RawOption = { checked: boolean; text: string };
export type LineKind = "tpl" | "own" | "unk"; // 서식 글 · 적은 글 · 가르지 않음
export type RawBlock =
  | { t: "file"; no: string | null; name: string }
  | { t: "page"; text: string }
  | { t: "section"; text: string }
  | { t: "opts"; options: RawOption[]; raw: string }
  | { t: "lines"; kind: LineKind; text: string };

const FILE_HEAD = /^\[(?:(\d+\s*\/\s*\d+)\s+)?(.{1,200}?)\]$/;
const PAGE = /^(\(\d+\s*쪽\s*중\s*제\s*\d+\s*쪽\)|210\s*㎜.*)$/;
const NUM_SECTION = /^\d+\.\s+\S/;

const norm = (s: string) => s.replace(/\s+/g, " ").trim();
const latinWords = (s: string) => (s.match(/[A-Za-zÀ-ÿ]{2,}/g) ?? []).length;

function parseOpts(t: string): RawOption[] | null {
  if (!t.startsWith("[")) return null;
  const opts: RawOption[] = [];
  for (const m of t.matchAll(/\[\s*([^\]\s]?)\s*\]\s*([^[]*)/g)) opts.push({ checked: m[1] !== "", text: m[2].trim() });
  return opts.length > 0 ? opts : null;
}

// ── 같은 서식의 다른 사건과 비교하는 기준 ──────────────────────────────────────────

export type Reference = { groupSize: number; kindAt: (lines: string[], i: number) => LineKind };

// "[1/2 표준 난민인정신청서 서식_무흐타르 칸.hwp]" → "표준 난민인정신청서 서식" (신청인 이름이 붙은 뒤쪽은 뗀다)
export function formKeys(text: string): string[] {
  const keys = new Set<string>();
  for (const m of text.matchAll(/^\[\s*\d+\s*\/\s*\d+\s+([^\]\n]+?)\]\s*$/gm)) {
    const base = m[1].replace(/\.(hwpx?|pdf|docx?|txt|csv)$/i, "").split("_")[0].trim();
    if (base) keys.add(base);
  }
  return [...keys];
}

// others: 이 사건을 뺀 다른 사건들의 원문. 같은 서식(formKeys가 겹침)으로 쓴 것만 기준으로 삼는다.
// 기준이 되는 사건이 없으면 null — 그때는 가르지 않는다.
export function buildReference(current: string, others: string[]): Reference | null {
  const keys = formKeys(current);
  if (keys.length === 0) return null;
  const group = others.filter((o) => formKeys(o).some((k) => keys.includes(k)));
  if (group.length === 0) return null;

  const count = new Map<string, number>(); // 줄이 든 사건 수
  const pairs = new Map<string, number>(); // 바로 이어진 두 줄이 함께 든 사건 수
  for (const o of group) {
    const seen = new Set<string>();
    const seenPair = new Set<string>();
    let prev = "";
    for (const raw of o.split("\n")) {
      const n = norm(raw);
      if (!n) continue;
      seen.add(n);
      if (prev) seenPair.add(prev + "\u0001" + n);
      prev = n;
    }
    for (const n of seen) count.set(n, (count.get(n) ?? 0) + 1);
    for (const n of seenPair) pairs.set(n, (pairs.get(n) ?? 0) + 1);
  }
  const size = group.length;
  // 기준 사건이 1~2건이면 모두에 있어야 서식 글로 본다. 3건 이상이면 80% 이상.
  const need = size < 3 ? size : Math.ceil(size * 0.8);
  return {
    groupSize: size,
    kindAt(lines, i) {
      const n = norm(lines[i]);
      if ((count.get(n) ?? 0) < need) return "own";
      if (n.length >= 8 || size >= 3) return "tpl";
      // 기준이 적을 때 짧은 줄("성(姓)"·"1980. 1. 1."·"남")은 우연히 같은 값일 수 있다.
      // 앞뒤 줄과 짝을 지어 기준에도 그대로 이어져 있으면 서식 글, 아니면 가르지 않는다.
      const prev = i > 0 ? norm(lines[i - 1]) : "";
      const next = i + 1 < lines.length ? norm(lines[i + 1]) : "";
      const joined = (a: string, b: string) => (pairs.get(a + "\u0001" + b) ?? 0) >= need;
      return (prev && joined(prev, n)) || (next && joined(n, next)) ? "tpl" : "unk";
    },
  };
}

// 같은 서식으로 쓴 사건들 사이에서 서식에 인쇄된 줄의 모음(서식 이름 → 줄). 목록의 "구금 확인" 같은 낱말 찾기에서 서식 안의 질문
// ("구금 또는 구속 등을 받은 적이 있나요")이 걸리지 않게 하려고 서버에서도 쓴다. 같은 서식 사건이 2건 미만이면 가를 수 없어 비어 있다.
// 8자 이상인 줄만 센다(짧은 값이 우연히 같은 경우를 피하려고).
export function templateLineSets(texts: string[]): Map<string, Set<string>> {
  const groups = new Map<string, { n: number; count: Map<string, number> }>();
  for (const text of texts) {
    const keys = formKeys(text);
    if (keys.length === 0) continue;
    const seen = new Set<string>();
    for (const raw of text.split("\n")) {
      const n = norm(raw);
      if (n.length >= 8) seen.add(n);
    }
    for (const k of keys) {
      const g = groups.get(k) ?? { n: 0, count: new Map<string, number>() };
      g.n++;
      for (const n of seen) g.count.set(n, (g.count.get(n) ?? 0) + 1);
      groups.set(k, g);
    }
  }
  const out = new Map<string, Set<string>>();
  for (const [k, g] of groups) {
    if (g.n < 2) continue;
    const need = g.n < 3 ? g.n : Math.ceil(g.n * 0.8);
    out.set(k, new Set([...g.count].filter(([, c]) => c >= need).map(([line]) => line)));
  }
  return out;
}

// 서식에 인쇄된 줄을 뺀 글 — 낱말을 찾을 때만 쓰고 원문은 그대로 둔다
export function withoutTemplate(text: string, sets: Map<string, Set<string>>): string {
  const keys = formKeys(text).filter((k) => sets.has(k));
  if (keys.length === 0) return text;
  return text
    .split("\n")
    .filter((l) => {
      const n = norm(l);
      return !(n.length >= 8 && keys.some((k) => sets.get(k)!.has(n)));
    })
    .join("\n");
}

export function structureRaw(text: string, ref: Reference | null = null): RawBlock[] {
  const lines = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  const out: RawBlock[] = [];
  const push = (kind: LineKind, s: string) => {
    const last = out[out.length - 1];
    if (last && last.t === "lines" && last.kind === kind) last.text += "\n" + s;
    else out.push({ t: "lines", kind, text: s });
  };

  for (let li = 0; li < lines.length; li++) {
    const t = lines[li];
    const f = t.match(FILE_HEAD);
    if (f) {
      out.push(f[1] ? { t: "file", no: f[1].replace(/\s+/g, ""), name: f[2] } : { t: "section", text: t });
      continue;
    }
    if (PAGE.test(t)) {
      out.push({ t: "page", text: t });
      continue;
    }
    const opts = parseOpts(t);
    if (opts) {
      out.push({ t: "opts", options: opts, raw: t });
      continue;
    }
    // 번호 붙은 큰 제목 ("3. 혼인사항 Marital Status") — 한글과 영문이 함께 있는 짧은 줄만
    if (NUM_SECTION.test(t) && t.length <= 70 && latinWords(t) > 0) {
      out.push({ t: "section", text: t });
      continue;
    }
    push(ref ? ref.kindAt(lines, li) : "unk", t);
  }
  return out;
}

// 확인용: 나눈 결과의 글자를 이어 붙인 것(공백·쌍점 제외)이 원문과 같은지
export function rawLetters(text: string): string {
  return text.replace(/[\s:：]/g, "");
}
export function blocksLetters(blocks: RawBlock[]): string {
  return blocks
    .map((b) => {
      if (b.t === "file") return `[${b.no ? b.no + " " : ""}${b.name}]`;
      if (b.t === "opts") return b.raw;
      return b.text;
    })
    .join("")
    .replace(/[\s:：]/g, "");
}
