// 국가 이름 사전 — 원문에서 국적·출신국을 뽑을 때 쓴다 (ADR-042). 한국어 · 영어 · 프랑스어 표기를 한 나라로 묶는다.
// 외부 호출 없음. 사전에 없는 나라는 찾지 못하고 실무자가 직접 적는다.
// 값(대표 이름)은 한국어 국가명이다.

// "한국어이름|별칭|별칭…" — 별칭은 영어·프랑스어·준말
const RAW = `
시리아|Syria|Syrie|Syrian
이라크|Iraq|Irak|Iraqi
이란|Iran|Iranian
아프가니스탄|Afghanistan|Afghan
파키스탄|Pakistan|Pakistani
방글라데시|Bangladesh|Bangladeshi
미얀마|Myanmar|Burma|Birmanie|Burmese
인도|India|Inde|Indian
스리랑카|Sri Lanka|Sri Lankan
네팔|Nepal|Nepali
중국|China|Chine|Chinese
베트남|Vietnam|Viet Nam|Vietnamese
캄보디아|Cambodia|Cambodge
태국|Thailand|Thaïlande|Thailande|Thai
필리핀|Philippines|Filipino
인도네시아|Indonesia|Indonésie|Indonesie|Indonesian
말레이시아|Malaysia|Malaisie
몽골|Mongolia|Mongolie
우즈베키스탄|Uzbekistan|Ouzbékistan|Ouzbekistan
카자흐스탄|Kazakhstan
키르기스스탄|Kyrgyzstan|Kirghizistan
타지키스탄|Tajikistan|Tadjikistan
투르크메니스탄|Turkmenistan|Turkménistan
러시아|Russia|Russie|Russian
우크라이나|Ukraine|Ukrainian
벨라루스|Belarus|Bélarus|Biélorussie
조지아|Georgia|Géorgie
아르메니아|Armenia|Arménie
아제르바이잔|Azerbaijan|Azerbaïdjan
터키|튀르키예|Turkey|Türkiye|Turkiye|Turquie|Turkish
레바논|Lebanon|Liban
요르단|Jordan|Jordanie
이스라엘|Israel|Israël
팔레스타인|Palestine|Palestinian
예멘|Yemen|Yémen
사우디아라비아|Saudi Arabia|Arabie saoudite
이집트|Egypt|Égypte|Egypte|Egyptian
리비아|Libya|Libye
튀니지|Tunisia|Tunisie
알제리|Algeria|Algérie|Algerie
모로코|Morocco|Maroc
수단|Sudan|Soudan
남수단|South Sudan|Soudan du Sud
에티오피아|Ethiopia|Éthiopie|Ethiopie
에리트레아|Eritrea|Érythrée|Erythree
소말리아|Somalia|Somalie
케냐|Kenya
우간다|Uganda|Ouganda
탄자니아|Tanzania|Tanzanie
르완다|Rwanda
부룬디|Burundi
콩고민주공화국|DR Congo|DRC|Democratic Republic of the Congo|RDC|République démocratique du Congo
콩고|Congo
카메룬|Cameroon|Cameroun
나이지리아|Nigeria|Nigéria
가나|Ghana
코트디부아르|Ivory Coast|Côte d'Ivoire|Cote d'Ivoire
기니|Guinea|Guinée
시에라리온|Sierra Leone
라이베리아|Liberia|Libéria
말리|Mali
니제르|Niger
차드|Chad|Tchad
부르키나파소|Burkina Faso
세네갈|Senegal|Sénégal
감비아|Gambia|Gambie
토고|Togo
베냉|Benin|Bénin
모리타니|Mauritania|Mauritanie
앙골라|Angola
모잠비크|Mozambique
짐바브웨|Zimbabwe
잠비아|Zambia|Zambie
남아프리카공화국|South Africa|Afrique du Sud
중앙아프리카공화국|Central African Republic|République centrafricaine
가봉|Gabon
마다가스카르|Madagascar
쿠바|Cuba
아이티|Haiti|Haïti
베네수엘라|Venezuela
콜롬비아|Colombia|Colombie
온두라스|Honduras
엘살바도르|El Salvador|Salvador
과테말라|Guatemala
니카라과|Nicaragua
멕시코|Mexico|Mexique
페루|Peru|Pérou
브라질|Brazil|Brésil
볼리비아|Bolivia|Bolivie
에콰도르|Ecuador|Équateur
세르비아|Serbia|Serbie
코소보|Kosovo
알바니아|Albania|Albanie
보스니아|Bosnia|Bosnie
미국|United States|USA|États-Unis|Etats-Unis
영국|United Kingdom|UK|Royaume-Uni
프랑스|France
독일|Germany|Allemagne
한국|대한민국|South Korea|Corée du Sud
북한|North Korea|Corée du Nord
일본|Japan|Japon
`;

type Entry = { name: string; alias: string[] };

export const COUNTRY_ENTRIES: Entry[] = RAW.trim()
  .split("\n")
  .map((line) => {
    const [first, ...rest] = line.split("|").map((s) => s.trim());
    // 한국어 이름이 둘이면(터키|튀르키예) 첫 번째를 대표로 쓴다
    return { name: first, alias: [first, ...rest] };
  });

// 영문·프랑스어는 낱말 경계, 한글은 앞뒤에 다른 한글 글자가 붙지 않을 때만 (예: "인도" ≠ "인도네시아", "콩고" ≠ "콩고민주공화국")
function patternOf(alias: string) {
  const esc = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return /[가-힣]/.test(alias)
    ? new RegExp(`(?<![가-힣])${esc}(?:국|공화국|인)?(?![가-힣])`, "i")
    : new RegExp(`(?<![A-Za-zÀ-ÿ])${esc}(?![A-Za-zÀ-ÿ])`, "i");
}

const COMPILED = COUNTRY_ENTRIES.flatMap((e) => e.alias.map((a) => ({ name: e.name, alias: a, re: patternOf(a) })))
  // 긴 별칭을 먼저 — "South Sudan"이 "Sudan"보다, "콩고민주공화국"이 "콩고"보다 먼저 걸리게
  .sort((a, b) => b.alias.length - a.alias.length);

// 짧은 글(라벨 옆 칸)에서 국가 하나를 찾는다. 걸린 별칭도 함께 돌려준다.
// 신청을 받는 나라(한국)는 출신국이 아니다 — 서식마다 "대한민국"이 계속 나오므로 라벨 옆·본문 빈도에서는 뺀다.
// (라벨 줄 "국적: 한국"처럼 값이 분명히 적힌 경우는 classify.ts가 skipHost 없이 그대로 읽는다)
const HOST = "한국";

export function findCountry(text: string, skipHost = false): { name: string; matched: string } | null {
  for (const c of COMPILED) {
    if (skipHost && c.name === HOST) continue;
    const m = text.match(c.re);
    if (m) return { name: c.name, matched: m[0] };
  }
  return null;
}

// 긴 글에서 가장 많이 나온 국가 (동점이면 먼저 나온 것). 본문에 라벨이 없을 때만 쓴다.
export function mostMentionedCountry(text: string): { name: string; matched: string; count: number } | null {
  const best = new Map<string, { matched: string; count: number; first: number }>();
  let rest = text;
  for (const c of COMPILED) {
    if (c.name === HOST) continue;
    const g = new RegExp(c.re.source, "gi");
    const hits = [...rest.matchAll(g)];
    if (hits.length === 0) continue;
    const cur = best.get(c.name);
    const first = hits[0].index ?? 0;
    best.set(c.name, {
      matched: cur?.matched ?? hits[0][0],
      count: (cur?.count ?? 0) + hits.length,
      first: Math.min(cur?.first ?? Infinity, first),
    });
    rest = rest.replace(g, " "); // 같은 글자를 짧은 별칭이 다시 세지 않게 지운다
  }
  const top = [...best.entries()].sort((a, b) => b[1].count - a[1].count || a[1].first - b[1].first)[0];
  return top ? { name: top[0], matched: top[1].matched, count: top[1].count } : null;
}
