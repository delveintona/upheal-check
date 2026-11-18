// 자동 분류 제안 — 원문에서 낱말·라벨을 찾아 정리 항목 후보를 보여 준다. AI·외부 호출 없음.
// 판단이 아니라 "이렇게 보인다"는 제안이고, 저장은 실무자가 확인한 뒤에만 한다 (ADR-018).
// 형식(폼·메일·전화 메모)과 상관없이 원문 글자만 본다. 원문은 읽기만 한다.

import { findCountry, mostMentionedCountry } from "./countries";
import type { DocumentKey } from "./documents";
import type { Reason } from "./types";

export type Suggestion<T> = { value: T; evidence: string };

export type Classification = {
  country: Suggestion<string> | null;
  reason: Suggestion<Reason> | null;
  documents: Suggestion<DocumentKey>[];
  language: Suggestion<string> | null;
};

// 사유별 낱말. 많이 걸린 사유 하나를 제안하고, 동점이면 제안하지 않는다.
const REASON_PATTERNS: Record<Exclude<Reason, "other">, RegExp[]> = {
  war: [
    /전쟁/, /내전/, /무력\s*충돌/, /포격/, /폭격/, /징집/, /징병/, /동원령/, /대피소/, /피난/,
    /\bwar\b/i, /\barmed\s+conflict\b/i, /\bshell(ed|ing)\b/i, /\bbomb(ed|ing)\b/i, /\bmobili[sz]ation\b/i,
    /\bconscript(ion|ed)?\b/i, /\bshelters?\b/i, /\bguerre\b/i, /\bconflit\s+arm[ée]\b/i, /\bbombard/i,
  ],
  disaster: [
    /재난/, /홍수/, /가뭄/, /지진/, /태풍/, /흉작/, /산사태/,
    /\bflood(s|ing)?\b/i, /\bdrought\b/i, /\bearthquake\b/i, /\bcyclone\b/i, /\bhurricane\b/i,
    /\binondation/i, /\bs[ée]cheresse\b/i, /\bs[ée]isme\b/i, /\btremblement de terre\b/i,
  ],
  political: [
    /정치/, /집회/, /시위/, /야당/, /체포/, /경찰서/, /소환/, /신원\s*조회/,
    /\bpolitic(al|s)\b/i, /\bprotest(s|ed|ers?)?\b/i, /\bopposition\b/i, /\bparty\s+member\b/i,
    /\barrest(ed)?\b/i, /\bdemonstration\b/i, /\bmanifestation\b/i, /\bpolitique\b/i, /\barr[êe]t[ée]/i,
  ],
  religion: [
    /종교/, /개종/, /교회/, /신앙/, /예배/,
    /\breligio(n|us)\b/i, /\bconver(t|ted|sion)\b/i, /\bchurch\b/i, /\bfaith\b/i, /\bworship\b/i,
    /\breligieu/i, /\b[ée]glise\b/i,
  ],
};

// 서류 낱말. 걸린 서류를 모두 제안한다 (있다/없다만, 내용은 보지 않는다).
const DOCUMENT_PATTERNS: Record<DocumentKey, RegExp[]> = {
  application_form: [/난민\s*신청서/, /\brefugee\s+application\s+form\b/i, /\bdemande\s+d'asile\b/i],
  persecution_evidence: [/체포\s*영장/, /증빙/, /유죄\s*판결/, /\barrest\s+warrant\b/i, /\bevidence\b/i, /\bpreuves?\b/i],
  media_links: [/기사/, /동영상/, /영상/, /https?:\/\/\S+/i, /\bnews\s+article\b/i, /\bvideo\b/i, /\bvid[ée]o\b/i],
  appeal_receipt: [/이의\s*신청\s*(접수증|서)/, /\bappeal\s+(receipt|form)\b/i, /\brecours\b/i],
  judgment_1: [/1\s*심\s*판결/, /제1심/, /\bfirst[-\s]instance\s+(judg(e)?ment|ruling)\b/i],
  judgment_2: [/2\s*심\s*판결/, /항소심\s*판결/, /\bappellate\s+(judg(e)?ment|ruling)\b/i],
  judgment_3: [/3\s*심\s*판결/, /대법원\s*판결/, /\bsupreme\s+court\s+(judg(e)?ment|ruling)\b/i],
};

// "출신국: B" 같은 라벨 줄. 폼을 복사해 붙인 원문에서 자주 나온다.
const COUNTRY_LABEL = /^\s*(?:출신국|국적|국가|country(?:\s+of\s+origin)?|nationality|pays|nationalit[ée])\s*[:：]\s*(.+?)\s*$/im;

export function classify(rawText: string, knownCountries: string[] = []): Classification {
  return {
    country: suggestCountry(rawText, knownCountries),
    reason: suggestReason(rawText),
    documents: suggestDocuments(rawText),
    language: suggestLanguage(rawText),
  };
}

// 라벨 뒤 칸에서 국가를 찾는다 — 한글 서식 표는 "국적 [칸] 시리아"처럼 콜론 없이 칸·줄로 나뉜다 (ADR-042)
const COUNTRY_LABEL_LOOSE =
  /(?:출신\s*국가|출신\s*국|출생\s*국|국\s*적|country\s+of\s+(?:origin|nationality)|nationality|pays\s+d['’]origine|nationalit[ée])/gi;

export function suggestCountry(text: string, known: string[] = []): Suggestion<string> | null {
  const pick = (name: string) => matchKnown(name, known) ?? name;

  const label = text.match(COUNTRY_LABEL);
  if (label) {
    const hit = findCountry(label[1]);
    return { value: hit ? pick(hit.name) : (matchKnown(label[1], known) ?? label[1]), evidence: label[0].trim() };
  }

  for (const m of text.matchAll(COUNTRY_LABEL_LOOSE)) {
    const after = text.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 60);
    const hit = findCountry(after, true);
    if (hit) return { value: pick(hit.name), evidence: `${m[0]} → ${hit.matched}` };
  }

  // 이미 쓰고 있는 국가명이 원문에 그대로 나오면 (예: "C국 출신")
  for (const c of [...known].sort((a, b) => b.length - a.length)) {
    if (text.includes(c)) return { value: c, evidence: c };
  }
  // "country B", "from B" — 가상 데이터의 한 글자 국가 표기
  const short = text.match(/\b(?:country|from|pays)\s+([A-Z])\b/);
  if (short) return { value: matchKnown(short[1], known) ?? `${short[1]}국`, evidence: short[0] };

  // 라벨이 없으면 본문에 가장 많이 나온 국가를 제안 (실무자가 확인)
  const most = mostMentionedCountry(text);
  if (most) return { value: pick(most.name), evidence: `본문에 ${most.count}회: ${most.matched}` };
  return null;
}

// "B" → "B국"처럼 이미 쓰는 이름으로 맞춘다.
function matchKnown(value: string, known: string[]) {
  const v = value.trim();
  return known.find((c) => c === v || c === `${v}국` || c.toLowerCase() === v.toLowerCase()) ?? null;
}

function suggestReason(text: string): Suggestion<Reason> | null {
  const scored = (Object.entries(REASON_PATTERNS) as [Reason, RegExp[]][])
    .map(([reason, patterns]) => {
      const hits = patterns.map((p) => text.match(p)?.[0]).filter((h): h is string => Boolean(h));
      return { reason, hits };
    })
    .filter((s) => s.hits.length > 0)
    .sort((a, b) => b.hits.length - a.hits.length);

  if (scored.length === 0) return null;
  if (scored[1] && scored[1].hits.length === scored[0].hits.length) return null; // 동점이면 실무자에게 맡긴다
  return { value: scored[0].reason, evidence: scored[0].hits.join(", ") };
}

function suggestDocuments(text: string): Suggestion<DocumentKey>[] {
  const found: Suggestion<DocumentKey>[] = [];
  for (const [key, patterns] of Object.entries(DOCUMENT_PATTERNS) as [DocumentKey, RegExp[]][]) {
    for (const p of patterns) {
      const m = text.match(p);
      if (m) {
        found.push({ value: key, evidence: m[0] });
        break;
      }
    }
  }
  return found;
}

// 쓰인 문자로 언어를 어림한다. 라틴 문자는 프랑스어 낱말이 보이면 프랑스어, 아니면 영어.
const SCRIPTS: { label: string; re: RegExp }[] = [
  { label: "한국어", re: /[가-힣]/g },
  { label: "아랍어", re: /[؀-ۿ]/g },
  { label: "러시아어", re: /[Ѐ-ӿ]/g },
  { label: "중국어", re: /[一-鿿]/g },
];
const FRENCH = /\b(je|nous|est|une|des|les|pour|avec|depuis|aide|besoin|motif|pays)\b/gi;

function suggestLanguage(text: string): Suggestion<string> | null {
  const counts = SCRIPTS.map((s) => ({ label: s.label, n: text.match(s.re)?.length ?? 0 }));
  const latin = text.match(/[A-Za-zÀ-ÿ]/g)?.length ?? 0;
  if (latin > 0) {
    const french = text.match(FRENCH)?.length ?? 0;
    counts.push({ label: french >= 3 ? "프랑스어" : "영어", n: latin });
  }
  const total = counts.reduce((sum, c) => sum + c.n, 0);
  if (total === 0) return null;
  // 글자 수가 10% 넘는 언어만 — "영어/한국어"처럼 여럿일 수 있다
  const main = counts.filter((c) => c.n / total >= 0.1).sort((a, b) => b.n - a.n);
  return { value: main.map((c) => c.label).join("/"), evidence: main.map((c) => `${c.label} ${c.n}자`).join(", ") };
}

// ------------------------------------------------------------
// 정리 상태 6칸 — 원문에 각 항목에 해당하는 말이 "있는지"만 본다 (ADR-021). 저장하지 않는다.
// 내용이 맞는지·충분한지는 판단하지 않는다. 비어 보이는 칸은 보완 요청을 쓸 때 참고만 한다.
// ------------------------------------------------------------

export const ITEM_LABELS = ["언제", "어디서", "누가", "무엇을", "왜", "서류"] as const;

const ITEM_PATTERNS: RegExp[][] = [
  // 언제
  [
    /언제/, /\b(19|20)\d{2}\b/, /\d{1,2}\s*(월|일)\b/, /\d+\s*년/, /작년|지난\s*(해|달|주)|어제|봄|여름|가을|겨울|초순|중순|하순|직후|이후/,
    /\b(january|february|march|april|may|june|july|august|september|october|november|december|spring|summer|autumn|fall|winter|yesterday|last\s+(year|month|week))\b/i,
    /\b(janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre|depuis)\b/i,
  ],
  // 어디서
  [
    /어디서|장소/, /도시|마을|시내|광장|공항|국경|수도|지역|북부|남부|동부|서부|경찰서|교회|사원|집\s*(과|에서|으로)?/,
    /\b(where|city|town|village|border|capital|airport|region|province|square|neighbou?rhood|home)\b/i,
    /\b(ville|village|aéroport|frontière|région|quartier)\b/i,
  ],
  // 누가
  [
    /누가|가해자/, /경찰|군인|군대|정부군|정부|당국|정보기관|민병대|반군|무장\s*단체|종교\s*경찰|가족|배우자|부대/,
    /\b(who|police|army|soldiers?|military|government|authorities|militia|rebels?|family|husband|wife)\b/i,
    /\b(police|armée|soldats?|gouvernement|autorités|milice|famille)\b/i,
  ],
  // 무엇을
  [
    /무엇을|무슨\s*일/, /체포|폭행|폭력|위협|협박|구금|고문|공격|박해|조사|소환|포격|폭격|징집|감시|내쫓|잠기|잃었|당했/,
    /\b(what happened|arrest(ed)?|beat(en)?|threat(en(ed)?)?|attack(ed)?|tortur(e|ed)|detain(ed)?|persecut(ed|ion)|shell(ed|ing)|summon(ed)?)\b/i,
    /\b(arrêté|menacé|frappé|torturé|évacué|inondations?)\b/i,
  ],
  // 왜
  [
    /왜|돌아갈\s*수\s*없|돌아가(면|도|서)|귀국하면|귀국\s*시|처벌|위험/,
    /\b(why|cannot return|can't (go|return)|if i (go back|return)|punish(ed|ment)?|danger)\b/i,
    /\b(retourner|danger|puni)\b/i,
  ],
];

// 폼 질문 문구("언제 일어난 일인가요?")만으로 칸이 차지 않게, 물음표로 끝나는 질문 줄과 "질문?: " 머리는 빼고 답만 본다.
function answersOnly(rawText: string) {
  return rawText
    .split(/\r?\n/)
    .filter((line) => !/[?？]\s*$/.test(line))
    .map((line) => line.replace(/^.*[?？]\s*[:：]\s*/, ""))
    .join("\n");
}

// documents: 실무자가 체크한 "함께 낸 서류" 수. 없으면 원문 서류 낱말(classify)로 본다.
export function itemsPresent(rawText: string, documents = 0): boolean[] {
  const answers = answersOnly(rawText);
  const found = ITEM_PATTERNS.map((patterns) => patterns.some((p) => p.test(answers)));
  found.push(documents > 0 || suggestDocuments(rawText).length > 0);
  return found;
}
