import type { MetadataRoute } from "next";

// 앱으로 설치할 때 쓰는 정보 (PWA, ADR-031). 공용 앱 하나 — 첫 화면에서 시작하고,
// 로그인한 사용자는 업무 화면(실무자 배정된 사건 · 신청자 내 신청)으로 간다(proxy·로그인 동작 그대로).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "아프로 APRO",
    short_name: "APRO",
    description: "공익법센터 어필 실무자용 인테이크 정리·현황 대시보드",
    lang: "ko",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#F2F4F7",
    theme_color: "#2C4059",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
