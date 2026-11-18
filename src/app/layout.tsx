import type { Metadata, Viewport } from "next";
import "./globals.css";
import { LinkContextMenu } from "@/components/link-context-menu";
import { PwaRegister } from "@/components/pwa";

export const metadata: Metadata = {
  title: "아프로 APRO",
  description: "공익법센터 어필 실무자용 인테이크 정리·현황 대시보드",
  robots: { index: false, follow: false },
  // 앱으로 설치 (PWA, ADR-031) — manifest는 app/manifest.ts
  applicationName: "아프로 APRO",
  appleWebApp: { capable: true, title: "APRO", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#2C4059",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font -- 앱 라우터 루트 레이아웃이라 모든 화면에 적용된다 */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;600;700&family=Gowun+Batang&display=swap"
        />
      </head>
      <body className="min-h-full font-sans text-sm">
        {children}
        <LinkContextMenu />
        <PwaRegister />
      </body>
    </html>
  );
}
