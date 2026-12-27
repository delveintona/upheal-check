"use client";

import { useEffect, useRef } from "react";
import { isLand } from "@/lib/land-polygons";

// 로그인 화면의 점 지구본 (ADR-068) — 하프톤처럼 대륙만 금색 점으로 찍는다. 왼쪽 위에서 빛이 오는 듯
// 밝은 쪽은 크고 짙은 점, 그늘 쪽(오른쪽 아래)과 가장자리는 작고 옅은 점이라 구의 몸통을 따로 칠하지 않아도 둥글게 보이고
// 흰 바탕으로 자연스럽게 번져 사라진다. 캔버스 하나, 의존성 없음.
// 마우스를 올리면 커서 둘레의 점들이 살짝 퍼지며 커졌다가, 떠나면 부드럽게 돌아온다(움직임 줄이기 설정이면 없음).
// 색은 CSS 토큰(--apro-gold 등)에서 읽는다. 움직임 줄이기 설정이면 멈춘 그림 한 장, 화면에 안 보이면 멈춘다. 장식이라 화면 읽기 프로그램에는 숨긴다.

const STEP = 2.3; // 점 간격(도)
const TILT = (22 * Math.PI) / 180; // 북쪽이 살짝 보이게 기울인다
const START_LON = 112; // 처음 가운데 경도 — 아시아·오스트레일리아가 보이게
const DEG_PER_SEC = 7;
// 빛이 오는 방향 (왼쪽 위, 보는 쪽으로)
const LX = -0.5;
const LY = 0.5;
const LZ = 0.7;
const LLEN = Math.hypot(LX, LY, LZ);

type P = { lon: number; land: boolean; sinLat: number; cosLat: number };

function buildDots(): P[] {
  const out: P[] = [];
  for (let lat = -84; lat <= 84; lat += STEP) {
    const cos = Math.cos((lat * Math.PI) / 180);
    const n = Math.max(1, Math.round(360 / (STEP / cos)));
    for (let k = 0; k < n; k++) {
      const lon = -180 + (k + (Math.round((lat + 84) / STEP) % 2) * 0.5) * (360 / n);
      out.push({ lon: (lon * Math.PI) / 180, land: isLand(lon, lat), sinLat: Math.sin((lat * Math.PI) / 180), cosLat: cos });
    }
  }
  return out;
}

export function DotGlobe({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dots = buildDots();
    const css = getComputedStyle(document.documentElement);
    const gold = css.getPropertyValue("--apro-gold").trim() || "#E0A21A";
    const goldDeep = css.getPropertyValue("--apro-gold-deep").trim() || "#B07A0A";
    const goldSoft = css.getPropertyValue("--apro-gold-soft").trim() || "#F6E3B0";

    // 바다의 아주 옅은 금빛 — 가장자리에서 완전히 투명해져 흰 바탕과 경계가 생기지 않는다
    const rgb = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(goldSoft);
    const tint = (a: number) => (rgb ? `rgba(${parseInt(rgb[1], 16)}, ${parseInt(rgb[2], 16)}, ${parseInt(rgb[3], 16)}, ${a})` : `rgba(246, 227, 176, ${a})`);

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let size = 0;
    let raf = 0;
    let visible = true;
    let start = 0;
    let base = 0; // 멈췄다 다시 돌 때 이어서 돌도록 지금까지의 시간을 둔다
    let elapsed = 0;
    // 마우스 — 가까운 점이 바깥으로 밀려 퍼진다. 세기(s)는 천천히 따라가서 올릴 때·뗄 때 출렁이지 않고 번진다
    const mouse = { x: 0, y: 0, target: 0, s: 0 };
    const sinT = Math.sin(TILT);
    const cosT = Math.cos(TILT);

    function resize() {
      const rect = canvas!.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      size = rect.width;
      canvas!.width = Math.round(rect.width * dpr);
      canvas!.height = Math.round(rect.width * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function draw(t: number) {
      const rot = ((START_LON - (DEG_PER_SEC * t) / 1000) * Math.PI) / 180; // 지구는 동쪽으로 도니 가운데 경도는 줄어든다
      const R = size * 0.46;
      const c = size / 2;
      const rMax = size * 0.0062; // 가장 밝은 쪽 대륙 점의 반지름
      ctx!.clearRect(0, 0, size, size);
      const sea = ctx!.createRadialGradient(c - R * 0.22, c - R * 0.28, R * 0.05, c, c, R * 1.04);
      sea.addColorStop(0, tint(0.4));
      sea.addColorStop(0.6, tint(0.3));
      sea.addColorStop(1, tint(0.12));
      ctx!.fillStyle = sea;
      ctx!.beginPath();
      ctx!.arc(c, c, R * 1.04, 0, Math.PI * 2);
      ctx!.fill();
      const reach = R * 0.42; // 퍼지는 범위
      const push = R * 0.075; // 가장 많이 밀리는 거리
      // 바다 점 먼저, 대륙 점을 위에
      for (const pass of [false, true]) {
        for (const d of dots) {
          if (d.land !== pass) continue;
          const l = d.lon - rot;
          const x = d.cosLat * Math.sin(l);
          const y0 = d.sinLat;
          const z0 = d.cosLat * Math.cos(l);
          const y = y0 * cosT - z0 * sinT;
          const z = y0 * sinT + z0 * cosT;
          if (z <= 0.03) continue;
          const lit = Math.max(0, (x * LX + y * LY + z * LZ) / LLEN); // 0(그늘) ~ 1(가장 밝음)
          const k = 0.42 + 0.58 * Math.pow(lit, 0.85); // 그늘 쪽도 흐려 사라지지 않고 또렷이 보이게 바닥을 높였다
          const squash = 0.35 + 0.65 * z; // 가장자리로 갈수록 작게
          // 커서 둘레의 점은 바깥으로 밀리고 조금 커진다
          let sx = c + R * x;
          let sy = c - R * y;
          let grow = 1;
          if (mouse.s > 0.002) {
            const dx = sx - mouse.x;
            const dy = sy - mouse.y;
            const dist = Math.hypot(dx, dy);
            if (dist < reach) {
              const f = Math.pow(1 - dist / reach, 2) * mouse.s;
              const m = dist > 0.001 ? (push * f) / dist : 0;
              sx += dx * m;
              sy += dy * m;
              grow = 1 + 0.7 * f;
            }
          }
          ctx!.beginPath();
          if (d.land) {
            ctx!.globalAlpha = Math.min(1, 0.3 + 0.75 * k);
            ctx!.fillStyle = k > 0.88 ? goldDeep : gold;
            ctx!.arc(sx, sy, rMax * (0.4 + 0.6 * k) * squash * grow, 0, Math.PI * 2);
          } else {
            ctx!.globalAlpha = 0.22 + 0.4 * k; // 그늘 쪽에도 아주 옅게 남겨 바다가 새하얗게 비지 않게
            ctx!.fillStyle = gold;
            ctx!.arc(sx, sy, rMax * 0.24 * (0.4 + 0.6 * k) * squash * grow, 0, Math.PI * 2);
          }
          ctx!.fill();
        }
      }
      ctx!.globalAlpha = 1;
    }

    function frame(now: number) {
      if (!start) start = now;
      mouse.s += (mouse.target - mouse.s) * 0.1;
      elapsed = base + now - start;
      draw(elapsed);
      raf = visible && !reduce.matches ? requestAnimationFrame(frame) : 0;
    }

    function play() {
      cancelAnimationFrame(raf);
      if (reduce.matches) {
        draw(0);
        return;
      }
      if (!visible) return;
      base = elapsed;
      start = 0;
      raf = requestAnimationFrame(frame);
    }

    resize();
    play();
    const ro = new ResizeObserver(() => {
      resize();
      if (!raf) draw(elapsed);
    });
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) play();
    });
    io.observe(canvas);
    const onMove = (e: PointerEvent) => {
      if (reduce.matches) return;
      const rect = canvas.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * size;
      mouse.y = ((e.clientY - rect.top) / rect.height) * size;
      mouse.target = 1;
    };
    const onLeave = () => {
      mouse.target = 0;
    };
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerleave", onLeave);
    const onReduce = () => play();
    reduce.addEventListener("change", onReduce);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      reduce.removeEventListener("change", onReduce);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return <canvas ref={ref} aria-hidden className={`block aspect-square w-full ${className}`} />;
}
