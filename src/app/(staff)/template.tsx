// 메뉴를 눌러 화면이 바뀔 때마다 새로 그려진다(Next.js template) — 내용이 툭 바뀌지 않고 살짝 떠오르며 나타난다 (ADR-054).
// h-full: 안쪽 화면들이 min-h-full로 높이를 채우는 틀을 그대로 이어 준다.
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="enter-rise h-full">{children}</div>;
}
