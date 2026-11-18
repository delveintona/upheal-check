import Link from "next/link";
import { SiteHeader } from "@/components/site-header";

export const metadata = { title: "About | 아프로 APRO" };

const FEATURES = [
  { title: "인테이크 통합", body: "메일·기존 폼 등 여러 형식으로 들어온 조력 요청을 같은 항목 구조로 정리해 저장합니다." },
  { title: "접수 현황", body: "신규·검토 중·보완 요청·진행 중·종결의 처리 단계와 담당자, 긴급한 구금 건을 한 화면에서 봅니다." },
  { title: "현재·과거 사건", body: "국가·사유·접수 시기·서류 조건으로 비슷한 사건을 묶어 보고, 조사한 자료와 대응을 다시 씁니다." },
  { title: "사건 상세·원문", body: "원문은 그대로, 정리한 항목은 옆에 따로 둡니다. 원문과 정리본을 섞지 않습니다." },
];

const PRINCIPLES = [
  { title: "원문 보존", body: "원문은 한 글자도 바꾸지 않습니다. 수정·삭제 기능을 만들지 않고 데이터베이스에서도 막습니다." },
  { title: "요약·번역·판단 없음", body: "요약은 무엇을 뺄지 고르는 판단이고, 번역문은 본인의 진술이 아닙니다. 시스템은 분류와 표시만 합니다." },
  { title: "외부 AI로 보내지 않음", body: "인테이크에는 노출되면 생명이 위험할 수 있는 정보가 담깁니다. 외부 서비스로 보내지 않습니다." },
  { title: "가상·비식별 데이터만", body: "실제 인테이크는 공익법센터 어필과 합의하기 전까지 넣지 않습니다. 지금 화면의 사건은 모두 가상입니다." },
];

export default function AboutPage() {
  return (
    <div className="min-h-screen">
      {/* 단체 분류는 머리글 메뉴(유관기관)에 있으므로 분류 막대는 단체 목록 화면에만 둔다 (ADR-035) */}
      <SiteHeader current="about" />

      <section className="border-b border-gray-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-8">
          <p className="text-xs font-semibold tracking-widest text-accent">ABOUT</p>
          <h1 className="mt-1 text-3xl font-bold text-gray-900">
            아프로 <span className="text-gray-400">APRO</span>
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-gray-600">
            난민 법률지원 단체인 공익법센터 어필의 실무자가 제각각 들어오는 조력 요청을 같은 항목으로 정리하고, 현황과 비슷한
            사건을 한 화면에서 보는 실무형 도구입니다. 판단이 필요 없는데 시간을 잡아먹는 일 — 형식 통일, 분류, 현황 파악 —
            만 줄여서, 실무자의 시간을 도움이 필요한 사람에게 돌려드립니다.
          </p>
        </div>
      </section>

      <main className="mx-auto max-w-7xl space-y-10 px-4 py-10 sm:px-8">
        <Block title="왜 만드는가">
          <p className="max-w-3xl text-sm leading-relaxed text-gray-600">
            공익법센터 어필은 매년 200~300건의 조력 요청을 메일과 여러 형식의 폼으로 받습니다. 형식이 제각각이라 정리에
            실무자 시간이 많이 들고, 요청 한 건의 결정까지 2~4주가 걸립니다. 구금된 긴급 신청자도 같은 대기열에 섞여
            있습니다. 그래서 질문을 &ldquo;어떻게 더 데려올까&rdquo;에서 &ldquo;어떻게 더 처리할까&rdquo;로 바꿨습니다.
          </p>
        </Block>

        <Block title="무엇을 하나요">
          <Cards items={FEATURES} />
        </Block>

        <Block title="타협하지 않는 것">
          <Cards items={PRINCIPLES} />
        </Block>

        <div className="flex flex-wrap items-center gap-3 rounded bg-white p-6 shadow-sm">
          <p className="text-sm text-gray-600">실무자 계정이 있으신가요?</p>
          <Link href="/#staff-login" className="rounded bg-accent px-5 py-2 text-sm font-semibold text-white hover:bg-accent-dark">
            로그인하러 가기
          </Link>
        </div>
      </main>

      <footer className="py-6 text-center text-xs text-gray-400">
        아프로 APRO · 카카오 테크 포 임팩트 · 고려대학교 세종캠퍼스 Upheal팀
      </footer>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-4 text-lg text-gray-700">
        <span className="mb-2 block h-0.5 w-8 bg-accent" aria-hidden />
        {title}
      </h2>
      {children}
    </section>
  );
}

function Cards({ items }: { items: { title: string; body: string }[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((i) => (
        <li key={i.title} className="rounded bg-white p-5 shadow-sm">
          <p className="font-semibold text-gray-900">{i.title}</p>
          <p className="mt-2 text-sm leading-relaxed text-gray-600">{i.body}</p>
        </li>
      ))}
    </ul>
  );
}
