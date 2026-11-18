// 아프로 앱 아이콘 PNG 만들기 — 로고(노란 바탕 + 남색 집)를 next/og로 그린다 (ADR-031).
// 로고를 바꿨을 때만 다시 돌린다: node scripts/make-icons.mjs "$(pwd)"
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const project = process.argv[2];
const require = createRequire(project + "/package.json");
const React = require("react");
const { ImageResponse } = await import("file:///" + project + "/node_modules/next/dist/compiled/@vercel/og/index.node.js");
const h = React.createElement;

// pad: 집 그림을 둘 안쪽 여백 비율 (마스크용은 가장자리가 잘려도 되게 넓게)
function logo(size, { pad, rounded }) {
  const inner = Math.round(size * (1 - pad * 2));
  return h(
    "div",
    { style: { width: size, height: size, display: "flex", alignItems: "center", justifyContent: "center", background: "#FFD461", borderRadius: rounded ? Math.round(size * 0.22) : 0 } },
    h(
      "svg",
      { width: inner, height: inner, viewBox: "7 5.5 16 18.5" },
      h("path", { d: "M9 22V11l6-3.5 6 3.5v11", fill: "none", stroke: "#2C4059", strokeWidth: 1.8, strokeLinejoin: "round" }),
      h("path", { d: "M13 22v-5h4v5", fill: "none", stroke: "#2C4059", strokeWidth: 1.8, strokeLinejoin: "round" }),
    ),
  );
}

const out = project + "/public/icons";
mkdirSync(out, { recursive: true });
const jobs = [
  ["icon-192.png", 192, { pad: 0.2, rounded: true }],
  ["icon-512.png", 512, { pad: 0.2, rounded: true }],
  ["maskable-512.png", 512, { pad: 0.3, rounded: false }],
  ["apple-touch-icon.png", 180, { pad: 0.2, rounded: false }],
];
for (const [name, size, opt] of jobs) {
  const res = new ImageResponse(logo(size, opt), { width: size, height: size });
  writeFileSync(`${out}/${name}`, Buffer.from(await res.arrayBuffer()));
  console.log(name, size);
}
