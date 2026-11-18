import { SiteHeader } from "@/components/site-header";
import { ACTIVITY_POSTS, newestFirst, postHref, type ActivityPost } from "@/lib/activities";
import { isExternal } from "@/lib/orgs";

export const metadata = { title: "활동 소개 | 아프로 APRO" };

// 활동 소개 (공개, ADR-035) — 국내 회원 단체가 공유한 활동 소식을 최신순으로 모두 보여 준다.
// 첫 화면 배너는 이 목록에서 단체마다 3개, 모두 10개까지만 고른다(lib/activities.ts).
// 아직 공유받은 소식이 없어 빈 안내만 보인다. 지어낸 소식을 넣지 않는다.
export default function ActivitiesPage() {
  const posts = newestFirst(ACTIVITY_POSTS);
  return (
    <div className="min-h-screen">
      <SiteHeader current="activities" />

      <section className="border-b border-gray-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-8">
          <p className="text-xs font-semibold tracking-widest text-accent">회원 단체 소식</p>
          <h1 className="mt-1 text-2xl font-bold text-gray-900">활동 소개</h1>
          <p className="mt-1 text-sm text-gray-500">국내 회원 단체가 공유한 활동 소식을 최신순으로 모아 보여 줍니다.</p>
        </div>
      </section>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-8">
        {posts.length === 0 ? (
          <div className="rounded bg-white px-4 py-12 text-center shadow-sm">
            <p className="font-medium text-gray-700">아직 올라온 활동이 없습니다</p>
            <p className="mt-1 text-sm text-gray-500">회원 단체가 활동을 공유하면 이곳에 차례로 보입니다.</p>
          </div>
        ) : (
          <ul className="space-y-4">
            {posts.map((p) => (
              <li key={p.id} id={p.id} className="scroll-mt-20">
                <PostCard post={p} />
              </li>
            ))}
          </ul>
        )}
      </main>

      <footer className="py-6 text-center text-xs text-gray-400">
        아프로 APRO · 카카오 테크 포 임팩트 · 고려대학교 세종캠퍼스 Upheal팀
      </footer>
    </div>
  );
}

function PostCard({ post }: { post: ActivityPost }) {
  const href = post.href ? postHref(post) : null;
  return (
    <article className="flex gap-5 rounded bg-white p-5 shadow-sm">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-accent">
          {post.orgName} · <time dateTime={post.date}>{post.date}</time>
        </p>
        <h2 className="mt-1.5 text-lg font-bold leading-snug text-gray-900">{post.title}</h2>
        {post.summary && <p className="mt-2 text-sm leading-relaxed text-gray-600">{post.summary}</p>}
        {href && (
          <a
            href={href}
            {...(isExternal(href) ? { target: "_blank", rel: "noopener noreferrer" } : {})}
            className="mt-3 inline-block text-sm font-medium text-accent hover:underline"
          >
            {isExternal(href) ? "원문 보기 ↗" : "자세히 보기 →"}
          </a>
        )}
      </div>
      {post.image && (
        // eslint-disable-next-line @next/next/no-img-element -- 단체가 공유한 그림, 크기를 미리 알 수 없다
        <img src={post.image} alt="" className="hidden h-28 w-40 shrink-0 rounded object-cover sm:block" />
      )}
    </article>
  );
}
