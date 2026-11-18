"use client";

import { useEffect, useRef, useState } from "react";

type MenuState = { x: number; y: number; href: string };

// 다른 페이지로 가는 링크·버튼(<a href>)을 우클릭하면 "새 탭에서 열기 / 링크 복사" 메뉴를 띄운다.
// 필터 요소(data-link-menu="off" 안쪽)와 같은 페이지 안 이동(#…)은 브라우저 기본 메뉴를 그대로 둔다.
// 루트 레이아웃에 한 번만 둔다 — 문서 전체에서 이벤트를 위임받는다.
export function LinkContextMenu() {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      const anchor = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor || anchor.closest('[data-link-menu="off"]')) return;
      const raw = anchor.getAttribute("href") ?? "";
      if (!raw || raw.startsWith("#") || raw.startsWith("javascript:")) return;

      e.preventDefault();
      // 키보드(메뉴 키·Shift+F10)로 열면 좌표가 0 — 링크 아래에 띄운다
      let { clientX: x, clientY: y } = e;
      if (x === 0 && y === 0) {
        const r = anchor.getBoundingClientRect();
        x = r.left;
        y = r.bottom;
      }
      returnFocus.current = anchor;
      setCopied(false);
      setMenu({ x, y, href: anchor.href });
    };
    document.addEventListener("contextmenu", onContextMenu);
    return () => document.removeEventListener("contextmenu", onContextMenu);
  }, []);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onPointerDown = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        returnFocus.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    window.addEventListener("blur", close);
    menuRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("blur", close);
    };
  }, [menu]);

  if (!menu) return null;

  // 화면 밖으로 넘치지 않게
  const WIDTH = 176;
  const HEIGHT = 88;
  const left = Math.min(menu.x, window.innerWidth - WIDTH - 8);
  const top = Math.min(menu.y, window.innerHeight - HEIGHT - 8);

  async function copy() {
    try {
      await navigator.clipboard.writeText(menu!.href);
    } catch {
      // 클립보드 API를 못 쓰는 환경 — 임시 입력칸으로 복사
      const ta = document.createElement("textarea");
      ta.value = menu!.href;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setMenu(null), 700);
  }

  function openInNewTab() {
    window.open(menu!.href, "_blank", "noopener,noreferrer");
    setMenu(null);
  }

  const item =
    "flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-accent-light focus:bg-accent-light focus:outline-none";

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="링크 메뉴"
      style={{ left, top, width: WIDTH }}
      className="fixed z-[60] overflow-hidden rounded border border-gray-200 bg-white py-1 shadow-lg"
      onKeyDown={(e) => {
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        e.preventDefault();
        const buttons = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
        const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
        buttons[(i + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length]?.focus();
      }}
    >
      <button type="button" role="menuitem" onClick={openInNewTab} className={item}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
        </svg>
        새 탭에서 열기
      </button>
      <button type="button" role="menuitem" onClick={copy} className={item}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <rect x="9" y="9" width="11" height="11" rx="2" />
          <path d="M5 15V5a2 2 0 0 1 2-2h10" />
        </svg>
        {copied ? "복사했습니다" : "링크 복사"}
      </button>
    </div>
  );
}
