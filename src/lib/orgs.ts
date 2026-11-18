// 공개 화면 머리글 메뉴(유관기관·난민 신청 인테이크)와 단체 목록 화면에서 쓰는 공개 단체 정보.
// 모두 각 단체가 스스로 공개한 이름·홈페이지뿐이며 개인정보는 없다.
// 국내 회원·해외 연대 단체는 난민인권네트워크 공개 목록(refugeeswelcome.kr)을 2026-10-16에 옮겨 적었다.

export type Org = { name: string; url?: string; note?: string };
export type OrgSection = { title?: string; orgs: Org[] };

export type OrgCategory = {
  slug: "domestic" | "international" | "public" | "intake";
  title: string;
  description: string;
  tagline: string; // 머리글 메뉴 그림 카드의 한 줄 설명 (ADR-035)
  image: string; // 머리글 메뉴에 마우스를 올렸을 때 보이는 그림 (public/hero, 가로 3:2)
  source?: { label: string; url: string };
  sections: OrgSection[];
};

export const ORG_CATEGORIES: OrgCategory[] = [
  {
    slug: "domestic",
    title: "국내 회원 단체",
    description: "한국 사회 속 난민의 법률조력·권리옹호·생활지원을 함께하는 국내 단체입니다.",
    tagline: "난민 권리를 함께 지키는 국내 단체",
    image: "/hero/menu-domestic.svg",
    source: { label: "난민인권네트워크 국내 회원 단체", url: "https://refugeeswelcome.kr/members" },
    sections: [
      {
        title: "특별회원",
        orgs: [
          { name: "유엔난민기구 한국대표부", url: "https://www.unhcr.or.kr/" },
          { name: "국가인권위원회", url: "https://www.humanrights.go.kr/" },
          { name: "세이브더칠드런", url: "https://www.sc.or.kr/" },
          { name: "안산시글로벌청소년센터", url: "http://www.globalansan.com/" },
        ],
      },
      {
        title: "일반회원",
        orgs: [
          { name: "TFC (The First Contact for Refugees)" },
          { name: "공익법센터 어필", url: "http://www.apil.or.kr" },
          { name: "공익변호사와 함께하는 동행", url: "http://www.companion-lfpi.org/" },
          { name: "공익사단법인 정", url: "http://thejung.or.kr/" },
          { name: "공익인권법재단 공감", url: "https://www.kpil.org/" },
          { name: "국제난민지원단체 피난처", url: "http://www.pnan.org/" },
          { name: "글로벌호프", url: "http://www.globalhope.kr/" },
          { name: "난민인권센터", url: "https://nancen.org/" },
          { name: "동두천난민공동체" },
          { name: "동작FM", url: "https://djfm.modoo.at/" },
          { name: "민주사회를 위한 변호사모임 국제연대위원회", url: "http://minbyun.or.kr/" },
          { name: "사단법인 두루", url: "https://duroo.org/" },
          { name: "사단법인 선", url: "http://www.thesun.or.kr/" },
          { name: "사단법인 이주민센터친구", url: "http://www.chingune.or.kr/" },
          { name: "아시아의 친구들", url: "http://www.foa2002.or.kr/" },
          { name: "아시아평화를향한이주MAP", url: "https://mapcast.org/" },
          { name: "외국인이주노동자 인권을 위한 모임", url: "http://www.inkwon.or.kr/" },
          { name: "이주민지원공익센터 감동", url: "https://www.gamdonglove.org/" },
          { name: "천주교의정부교구 이주사목위원회" },
          { name: "천주교제주교구 이주사목센터 나오미" },
          { name: "재단법인 동천", url: "http://www.bkl.or.kr/" },
          { name: "재단법인 화우공익재단", url: "https://hwawoo.or.kr/" },
          { name: "제주평화인권연구소 왓", url: "https://jejuphri.com/" },
          { name: "참여연대", url: "https://www.peoplepower21.org/" },
          { name: "한국이주인권센터", url: "http://www.wahha.net/" },
        ],
      },
    ],
  },
  {
    slug: "international",
    title: "해외 연대 단체",
    description: "아시아·태평양 지역에서 난민 권리를 위해 연대하는 해외 단체입니다.",
    tagline: "아시아·태평양의 난민 연대 단체",
    image: "/hero/menu-international.svg",
    source: { label: "난민인권네트워크 해외 연대 단체", url: "https://refugeeswelcome.kr/overseas" },
    sections: [
      {
        orgs: [
          { name: "아시아태평양난민권리네트워크 (APRRN)", url: "https://aprrn.org/" },
          { name: "Forum for Refugees Japan", url: "http://frj.or.jp/" },
          { name: "TAHR Taiwan Association for Human Rights", url: "https://www.tahr.org.tw/content/25" },
        ],
      },
    ],
  },
  {
    slug: "public",
    title: "관련 정부·공공 기관",
    description: "난민 신청·체류·법률구조·인권 구제와 관련된 정부·공공 기관과 국제기구입니다.",
    tagline: "난민 신청·체류·법률구조 관련 기관",
    image: "/hero/menu-public.svg",
    sections: [
      {
        title: "정부·공공 기관",
        orgs: [
          { name: "법무부 출입국·외국인정책본부", url: "https://www.immigration.go.kr/", note: "난민 인정 심사·체류" },
          { name: "하이코리아", url: "https://www.hikorea.go.kr/", note: "체류 민원 · 외국인종합안내센터 1345" },
          { name: "국가인권위원회", url: "https://www.humanrights.go.kr/", note: "인권 침해 진정" },
          { name: "대한법률구조공단", url: "https://www.klac.or.kr/", note: "법률 상담·소송 구조 · 132" },
          { name: "국민권익위원회", url: "https://www.acrc.go.kr/", note: "행정 고충 민원" },
          { name: "다누리", url: "https://www.liveinkorea.kr/", note: "다국어 생활 정보" },
        ],
      },
      {
        title: "국제기구",
        orgs: [
          { name: "유엔난민기구 (UNHCR)", url: "https://www.unhcr.org/" },
          { name: "국제이주기구 (IOM)", url: "https://www.iom.int/" },
        ],
      },
    ],
  },
  {
    slug: "intake",
    title: "난민 신청 인테이크",
    description: "법률 조력을 요청하는 창구입니다. 아프로 온라인 인테이크 폼은 실데이터 합의 전까지 닫혀 있습니다.",
    tagline: "법률 조력을 요청하는 창구",
    image: "/hero/menu-intake.svg",
    sections: [
      {
        title: "아프로 APRO",
        orgs: [{ name: "아프로 온라인 인테이크 폼", url: "/signup", note: "가입 후 작성 · 현재 접수 준비 중" }],
      },
      {
        title: "조력 요청 창구",
        orgs: [
          { name: "공익법센터 어필", url: "http://www.apil.or.kr", note: "난민 법률 조력" },
          { name: "난민인권센터", url: "https://nancen.org/" },
          { name: "국제난민지원단체 피난처", url: "http://www.pnan.org/" },
          { name: "대한법률구조공단", url: "https://www.klac.or.kr/", note: "132" },
        ],
      },
    ],
  },
];

export function getOrgCategory(slug: string) {
  return ORG_CATEGORIES.find((c) => c.slug === slug);
}

export function isExternal(url: string) {
  return /^https?:\/\//.test(url);
}

// 단체 이름·메모에서 글자 그대로 찾는다(대소문자 무시). 맞는 단체가 없는 묶음은 뺀다.
export function filterSections(sections: OrgSection[], q: string | undefined): OrgSection[] {
  const term = q?.trim().toLowerCase();
  if (!term) return sections;
  return sections
    .map((s) => ({
      ...s,
      orgs: s.orgs.filter((o) => `${o.name} ${o.note ?? ""}`.toLowerCase().includes(term)),
    }))
    .filter((s) => s.orgs.length > 0);
}

export function countOrgs(sections: OrgSection[]) {
  return sections.reduce((n, s) => n + s.orgs.length, 0);
}
