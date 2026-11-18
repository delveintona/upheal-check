// 활동 소개 — 국내 회원 단체가 공유한 활동 소식 (ADR-035).
// 첫 화면 배너와 /activities 화면이 같은 목록을 쓴다. 각 회원 단체가 받을 단체 코드(orgCode)로 묶는다.
// 아직 공유받은 소식이 없어 비어 있다. 지어낸 소식을 넣지 않는다 — 단체가 공개한 내용만 옮겨 적는다.

export type ActivityPost = {
  id: string;
  orgCode: string; // 회원 단체 코드
  orgName: string;
  title: string;
  summary?: string;
  date: string; // YYYY-MM-DD
  href?: string; // 원문 주소. 없으면 /activities 화면의 같은 글로 간다
  image?: string;
};

export const ACTIVITY_POSTS: ActivityPost[] = [];

export const BANNER_MAX = 10; // 첫 화면 배너는 10장까지 (점도 10개까지)
export const BANNER_PER_ORG = 3; // 한 단체 소식은 3장까지 — 한 단체가 배너를 다 채우지 않게

// 최신 글이 먼저. 날짜가 같으면 목록에 적힌 순서를 지킨다 (sort는 안정 정렬).
export function newestFirst(posts: readonly ActivityPost[]): ActivityPost[] {
  return [...posts].sort((a, b) => b.date.localeCompare(a.date));
}

// 첫 화면 배너에 올릴 글 — 최신순으로 훑으며 단체마다 3개까지, 모두 10개까지 고른다.
export function bannerPosts(
  posts: readonly ActivityPost[],
  { max = BANNER_MAX, perOrg = BANNER_PER_ORG }: { max?: number; perOrg?: number } = {},
): ActivityPost[] {
  const picked: ActivityPost[] = [];
  const perOrgCount = new Map<string, number>();
  for (const post of newestFirst(posts)) {
    if (picked.length >= max) break;
    const n = perOrgCount.get(post.orgCode) ?? 0;
    if (n >= perOrg) continue;
    perOrgCount.set(post.orgCode, n + 1);
    picked.push(post);
  }
  return picked;
}

// 글이 가리키는 곳 — 원문 주소가 없으면 활동 소개 화면의 같은 글
export function postHref(post: ActivityPost): string {
  return post.href ?? `/activities#${post.id}`;
}
