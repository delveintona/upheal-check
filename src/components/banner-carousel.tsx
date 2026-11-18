"use client";

import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { BANNER_MAX, postHref, type ActivityPost } from "@/lib/activities";
import { isExternal } from "@/lib/orgs";

// 첫 화면 배너 — 회원 단체 활동 소개의 최신 글을 한 장씩 넘겨 보여 준다 (ADR-035).
//  - 좌우로 밀기(마우스 끌기·손가락), 배너에 초점이 있을 때 ← → Home End, 아래 점(최대 10개)으로 넘긴다.
//  - 5초마다 저절로 넘긴다. 사용자가 넘기면 15초 쉬었다가 다시 넘기고, 마우스를 올렸거나 키보드 초점이 안에 있으면 멈춘다.
//    동작 줄이기(prefers-reduced-motion)면 저절로 넘기지 않는다. 멈춤 단추로 끌 수 있다.
//  - 글이 없으면 빈 안내 배너 한 장만 둔다 (점 없음). 지어낸 글을 채우지 않는다.

const AUTO_MS = 5000;
const RESUME_MS = 15000;
const DRAG_START_PX = 6; // 이만큼 움직여야 끌기로 본다 — 그 전에 떼면 그냥 누르기(링크 열기)
const SWIPE_RATIO = 0.15; // 배너 너비의 15% 넘게 밀면 다음·이전 장
const FLICK_PX_PER_MS = 0.5; // 짧게 휙 밀어도 넘긴다

export function BannerCarousel({ posts }: { posts: ActivityPost[] }) {
  const slides = posts.slice(0, BANNER_MAX);
  return slides.length === 0 ? <EmptyBanner /> : <Carousel slides={slides} />;
}

function EmptyBanner() {
  return (
    <div className="flex min-h-44 items-center gap-5 rounded bg-white p-6 shadow-sm">
      <span className="hidden h-14 w-14 shrink-0 items-center justify-center rounded-full bg-canvas text-muted sm:flex" aria-hidden>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 5h12v14H6a2 2 0 0 1-2-2V5z" />
          <path d="M16 9h3a1 1 0 0 1 1 1v7a2 2 0 0 1-2 2h-2M7.5 9h5M7.5 12.5h5M7.5 16h3" />
        </svg>
      </span>
      <div className="min-w-0">
        <p className="font-semibold text-gray-900">아직 올라온 활동 소개가 없습니다</p>
        <p className="mt-1 text-sm text-gray-500">회원 단체가 활동을 공유하면 최신 소식이 여기에 보입니다.</p>
        <Link href="/activities" className="mt-3 inline-block text-sm font-medium text-accent hover:underline">
          활동 소개 보기 →
        </Link>
      </div>
    </div>
  );
}

type Drag = { id: number; x: number; y: number; t: number; active: boolean };

function Carousel({ slides }: { slides: ActivityPost[] }) {
  const count = slides.length;
  const multi = count > 1;
  const [index, setIndex] = useState(0);
  const [dx, setDx] = useState(0); // 끄는 중인 거리(px)
  const [dragging, setDragging] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false); // 키보드 초점이 배너 안에 있음
  const [stopped, setStopped] = useState(false); // 멈춤 단추
  const [resumeAt, setResumeAt] = useState(0); // 사용자가 넘긴 뒤 다시 저절로 넘기기 시작할 시각
  const reducedMotion = useReducedMotion();
  const viewportRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);

  const current = Math.min(index, count - 1);
  const autoplay = multi && !reducedMotion && !stopped;
  const running = autoplay && !hovered && !focused && !dragging;

  // 저절로 넘기기 — 장이 바뀔 때마다 5초를 새로 센다. 사용자가 넘겼으면 15초 뒤부터.
  // 화면이 가려지면(다른 화면으로 이동, Activity) 정리 함수가 타이머를 멈춘다.
  useEffect(() => {
    if (!running) return;
    const wait = Math.max(AUTO_MS, resumeAt - Date.now());
    const id = window.setTimeout(() => setIndex((i) => (i + 1) % count), wait);
    return () => window.clearTimeout(id);
  }, [running, current, resumeAt, count]);

  function goTo(i: number) {
    setIndex(Math.max(0, Math.min(count - 1, i)));
    setResumeAt(Date.now() + RESUME_MS);
  }

  // ← → Home End — 배너 안 어디에 초점이 있어도(배너·글 링크·점) 넘긴다
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (!multi) return;
    const next =
      e.key === "ArrowRight" ? (current + 1) % count
      : e.key === "ArrowLeft" ? (current - 1 + count) % count
      : e.key === "Home" ? 0
      : e.key === "End" ? count - 1
      : null;
    if (next === null) return;
    e.preventDefault();
    // 글 링크에 초점이 있으면 그 장이 가려지며(inert) 초점을 잃으므로 배너로 옮겨 둔다
    const viewport = viewportRef.current;
    if (viewport && viewport !== e.target && viewport.contains(e.target as Node)) viewport.focus();
    goTo(next);
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (!multi || (e.pointerType === "mouse" && e.button !== 0)) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, active: false };
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const mx = e.clientX - d.x;
    const my = e.clientY - d.y;
    if (!d.active) {
      if (Math.abs(mx) < DRAG_START_PX) return;
      if (Math.abs(my) > Math.abs(mx)) {
        drag.current = null; // 세로로 움직이면 끌기가 아니다 (화면 스크롤)
        return;
      }
      d.active = true;
      // 끌기로 정한 뒤에만 포인터를 잡는다 — 그 전에 잡으면 배너 안 링크가 눌리지 않는다
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // 이미 떼어진 포인터 — 잡지 않아도 끌기는 이어진다
      }
      window.getSelection()?.removeAllRanges();
      setDragging(true);
    }
    // 처음 장에서 오른쪽, 마지막 장에서 왼쪽으로 더 밀면 덜 따라온다
    const atEdge = (current === 0 && mx > 0) || (current === count - 1 && mx < 0);
    setDx(atEdge ? mx / 3 : mx);
  }

  function endDrag(e: PointerEvent<HTMLDivElement>, cancelled: boolean) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.active) return;
    setDragging(false);
    setDx(0);
    if (cancelled) return;
    // 끌기를 마친 뒤 바로 따라오는 click은 링크를 열지 않는다 (click이 안 오는 경우를 위해 곧 푼다)
    suppressClick.current = true;
    window.setTimeout(() => (suppressClick.current = false), 0);
    const mx = e.clientX - d.x;
    const width = viewportRef.current?.clientWidth || 1;
    const flick = Math.abs(mx) > 30 && Math.abs(mx) / Math.max(1, e.timeStamp - d.t) > FLICK_PX_PER_MS;
    if (mx <= -width * SWIPE_RATIO || (flick && mx < 0)) goTo(current + 1);
    else if (mx >= width * SWIPE_RATIO || (flick && mx > 0)) goTo(current - 1);
    else setResumeAt(Date.now() + RESUME_MS);
  }

  function onClickCapture(e: MouseEvent) {
    if (!suppressClick.current) return;
    suppressClick.current = false;
    e.preventDefault();
    e.stopPropagation();
  }

  function onFocus(e: FocusEvent<HTMLDivElement>) {
    // 마우스로 점을 누를 때 생기는 초점은 빼고, 키보드 초점일 때만 멈춘다
    if ((e.target as HTMLElement).matches(":focus-visible")) setFocused(true);
  }
  function onBlur(e: FocusEvent<HTMLDivElement>) {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
  }

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="회원 단체 활동 소식"
      onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
    >
      <div
        ref={viewportRef}
        role="group"
        tabIndex={multi ? 0 : undefined}
        aria-label={multi ? `소식 ${current + 1} / ${count}, 좌우 화살표 키로 넘기기` : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => endDrag(e, false)}
        onPointerCancel={(e) => endDrag(e, true)}
        onClickCapture={onClickCapture}
        onDragStart={(e) => e.preventDefault()}
        className={`overflow-hidden rounded outline-none focus-visible:ring-2 focus-visible:ring-accent ${
          multi ? "touch-pan-y" : ""
        } ${dragging ? "cursor-grabbing select-none" : multi ? "cursor-grab" : ""}`}
      >
        <div
          aria-live={running ? "off" : "polite"}
          className={`flex ${dragging ? "" : "transition-transform duration-500 ease-out motion-reduce:transition-none"}`}
          style={{ transform: `translateX(calc(${-current * 100}% + ${dx}px))` }}
        >
          {slides.map((post, i) => (
            <div
              key={post.id}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} / ${count}`}
              inert={i !== current}
              className="w-full shrink-0"
            >
              <Slide post={post} />
            </div>
          ))}
        </div>
      </div>

      {multi && (
        <div className="mt-3 flex items-center justify-center gap-2">
          <div role="group" aria-label="소식 고르기" className="flex items-center">
            {slides.map((post, i) => (
              <button
                key={post.id}
                type="button"
                aria-label={`${i + 1}번째 소식 보기`}
                aria-current={i === current ? "true" : undefined}
                onClick={() => goTo(i)}
                className="group flex h-6 items-center px-2"
              >
                <span
                  className={`block h-2 rounded-full transition-all motion-reduce:transition-none ${
                    i === current ? "w-5 bg-accent" : "w-2 bg-gray-300 group-hover:bg-gray-400"
                  }`}
                />
              </button>
            ))}
          </div>
          {!reducedMotion && (
            <button
              type="button"
              onClick={() => {
                setStopped((s) => !s);
                setResumeAt(0);
              }}
              aria-label={stopped ? "자동 넘김 다시 켜기" : "자동 넘김 멈추기"}
              data-tip={stopped ? "자동 넘김 켜기" : "자동 넘김 멈춤"}
              className="flex h-6 w-6 items-center justify-center rounded text-gray-500 hover:bg-gray-200 hover:text-gray-800"
            >
              {stopped ? (
                <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden>
                  <path d="M3 1.5v9l7-4.5z" />
                </svg>
              ) : (
                <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden>
                  <path d="M2.5 1.5h2.5v9H2.5zM7 1.5h2.5v9H7z" />
                </svg>
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// 배너 한 장 — 제목 링크가 장 전체를 덮어 어디를 눌러도 같은 글로 간다
function Slide({ post }: { post: ActivityPost }) {
  const href = postHref(post);
  const external = isExternal(href);
  return (
    <article className="relative flex h-full min-h-44 gap-5 rounded bg-white p-6 shadow-sm">
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="text-xs font-semibold text-accent">
          {post.orgName} · <time dateTime={post.date}>{post.date}</time>
        </p>
        <h3 className="mt-2 line-clamp-2 text-lg font-bold leading-snug text-gray-900">
          <Link
            href={href}
            draggable={false}
            {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
            className="outline-none after:absolute after:inset-0 after:rounded hover:underline focus-visible:underline"
          >
            {post.title}
          </Link>
        </h3>
        {post.summary && <p className="mt-2 line-clamp-2 text-sm text-gray-600">{post.summary}</p>}
        <span className="mt-auto pt-3 text-sm font-medium text-accent" aria-hidden>
          {external ? "원문 보기 ↗" : "자세히 보기 →"}
        </span>
      </div>
      {post.image && (
        // eslint-disable-next-line @next/next/no-img-element -- 단체가 공유한 그림, 크기를 미리 알 수 없다
        <img src={post.image} alt="" draggable={false} className="hidden h-32 w-48 shrink-0 rounded object-cover sm:block" />
      )}
    </article>
  );
}

// 동작 줄이기 설정 — 서버 화면에서는 줄이지 않는 것으로 보고, 브라우저에서 바로 맞춘다
const reducedQuery = "(prefers-reduced-motion: reduce)";
function subscribeReduced(cb: () => void) {
  const m = window.matchMedia(reducedQuery);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}
function useReducedMotion() {
  return useSyncExternalStore(subscribeReduced, () => window.matchMedia(reducedQuery).matches, () => false);
}
