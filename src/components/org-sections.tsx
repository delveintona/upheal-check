import Link from "next/link";
import { isExternal, type Org, type OrgSection } from "@/lib/orgs";

// 단체 묶음(특별회원·일반회원 등)과 카드 목록 — 분류 화면과 검색 결과 화면이 함께 쓴다.
export function OrgSections({ sections, headingLevel = 2 }: { sections: OrgSection[]; headingLevel?: 2 | 3 }) {
  const H = headingLevel === 2 ? "h2" : "h3";
  return (
    <>
      {sections.map((s, i) => (
        <section key={i} className="mb-10">
          {s.title && (
            <H className="mb-4 text-lg text-gray-700">
              <span className="mb-2 block h-0.5 w-8 bg-accent" aria-hidden />
              {s.title}
            </H>
          )}
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {s.orgs.map((o) => (
              <li key={o.name}>
                <OrgCard org={o} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

export function OrgCard({ org }: { org: Org }) {
  // 그림 칸을 없애고 이름·설명·홈페이지 주소로 구분한다 — 첫 글자만 크게 보이던 칸은 카드끼리 구분이 안 됐다 (ADR-030)
  const body = (
    <span className="flex items-start gap-3 p-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-50 text-sm font-bold text-accent ring-1 ring-gray-200" aria-hidden>
        {monogram(org.name)}
      </span>
      <span className="min-w-0">
        <span className="block font-medium leading-snug text-gray-900">{org.name}</span>
        {org.note && <span className="mt-0.5 block text-xs text-gray-500">{org.note}</span>}
        <span className="mt-1 block truncate text-xs text-gray-500">{!org.url ? "홈페이지 없음" : isExternal(org.url) ? `${hostOf(org.url)} ↗` : "바로 가기 →"}</span>
      </span>
    </span>
  );
  const cls = "block h-full rounded bg-white shadow-sm";
  if (!org.url) return <div className={cls}>{body}</div>;
  return (
    <Link
      href={org.url}
      {...(isExternal(org.url) ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className={`${cls} transition hover:-translate-y-0.5 hover:shadow-md`}
    >
      {body}
    </Link>
  );
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "홈페이지";
  }
}

// 로고 이미지를 가져오지 않고 단체명 첫 글자로 표시한다 (외부 이미지·상표 사용 없음).
function monogram(name: string) {
  const stripped = name.replace(/^(공익사단법인|사단법인|재단법인|국제난민지원단체|공익법센터)\s*/, "");
  return stripped.charAt(0).toUpperCase();
}
