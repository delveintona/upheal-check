// OCR 글자 오류율(CER) 재기 — 의존성 없는 Node 스크립트 (아프로/APRO, samples/ocr 측정용)
// ---------------------------------------------------------------------------------
// 쓰는 법:
//   node scripts/ocr-cer.mjs <OCR결과.txt> <정답.truth.txt> [--strip "<정규식>"] [--examples N]
//
//   예) node scripts/ocr-cer.mjs out/ko-statement.ocr.txt samples/ocr/ko-statement-scan.truth.txt
//       node scripts/ocr-cer.mjs out.txt samples/ocr/ko-statement-scan.truth.txt --strip "^--- \d+쪽 ---$"
//
// 계산 방법:
//   - 두 파일을 UTF-8 로 읽고 유니코드 NFC 로 맞춘다 (한글 자모 분리 저장 대비).
//   - --strip 정규식에 걸리는 줄은 양쪽에서 뺀다 (앱이 붙이는 쪽 구분선 등). 여러 번 줄 수 있다.
//   - 공백 정규화: 줄바꿈·탭·연속 공백을 공백 하나로 바꾸고 앞뒤 공백을 뗀다.
//   - 유니코드 코드 포인트 단위 레벤슈타인 거리(치환·삭제·삽입 각 1)를 구한다.
//   - CER = 거리 / 정답 글자 수 × 100 (%). 100%를 넘을 수 있다 (OCR이 글자를 많이 덧붙인 경우).
//   - 한국어 OCR은 띄어쓰기가 자주 틀리므로 "공백 무시 CER"(공백을 모두 지운 뒤 계산)도 함께 보여 준다.
//   - 정답 글자 종류별(한글·라틴·숫자·기호) 오류 수와 자주 틀린 글자 짝, 틀린 곳 예시를 출력한다.
//
// 원문을 고치지 않는다: 이 스크립트는 두 파일을 읽기만 한다.

import { readFileSync } from "node:fs";

// ------------------------------------------------------------ 인자
const args = process.argv.slice(2);
const files = [];
const strips = [];
let examples = 8;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--strip") strips.push(new RegExp(args[++i]));
  else if (args[i] === "--examples") examples = Number(args[++i]) || 0;
  else if (args[i] === "-h" || args[i] === "--help") usage(0);
  else files.push(args[i]);
}
if (files.length !== 2) usage(1);

function usage(code) {
  console.log("사용법: node scripts/ocr-cer.mjs <OCR결과.txt> <정답.truth.txt> [--strip \"<정규식>\"] [--examples N]");
  process.exit(code);
}

// ------------------------------------------------------------ 읽기·정규화
function load(path) {
  let t = readFileSync(path, "utf8").replace(/^﻿/, "").normalize("NFC");
  if (strips.length) t = t.split(/\r?\n/).filter((l) => !strips.some((re) => re.test(l.trim()))).join("\n");
  return t;
}
const norm = (t) => t.replace(/\s+/gu, " ").trim();
const noSpace = (t) => t.replace(/\s+/gu, "");

const ocrRaw = load(files[0]);
const truthRaw = load(files[1]);
const hyp = [...norm(ocrRaw)]; // 코드 포인트 배열
const ref = [...norm(truthRaw)];

// ------------------------------------------------------------ 레벤슈타인
// 거리만: 두 줄 배열 (메모리 O(m))
function distance(a, b) {
  const m = b.length;
  let prev = new Uint32Array(m + 1), cur = new Uint32Array(m + 1);
  for (let j = 0; j <= m; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    const ai = a[i - 1];
    for (let j = 1; j <= m; j++) {
      const sub = prev[j - 1] + (ai === b[j - 1] ? 0 : 1);
      const del = prev[j] + 1, ins = cur[j - 1] + 1;
      cur[j] = sub < del ? (sub < ins ? sub : ins) : del < ins ? del : ins;
    }
    [prev, cur] = [cur, prev];
  }
  return prev[m];
}

// 정렬(어디가 틀렸는지)까지: 방향표 1바이트/칸. 너무 크면 생략.
const MAX_CELLS = 60_000_000; // 약 60MB
function align(r, h) {
  const n = r.length, m = h.length;
  if ((n + 1) * (m + 1) > MAX_CELLS) return null;
  const dir = new Uint8Array((n + 1) * (m + 1)); // 0 일치, 1 치환, 2 삭제(정답 글자 빠짐), 3 삽입(OCR이 덧붙임)
  let prev = new Uint32Array(m + 1), cur = new Uint32Array(m + 1);
  for (let j = 0; j <= m; j++) { prev[j] = j; dir[j] = 3; }
  for (let i = 1; i <= n; i++) {
    cur[0] = i; dir[i * (m + 1)] = 2;
    for (let j = 1; j <= m; j++) {
      const same = r[i - 1] === h[j - 1];
      const sub = prev[j - 1] + (same ? 0 : 1), del = prev[j] + 1, ins = cur[j - 1] + 1;
      let best = sub, d = same ? 0 : 1;
      if (del < best) { best = del; d = 2; }
      if (ins < best) { best = ins; d = 3; }
      cur[j] = best; dir[i * (m + 1) + j] = d;
    }
    [prev, cur] = [cur, prev];
  }
  // 거꾸로 따라가며 연산 목록 만들기
  const ops = [];
  let i = n, j = m;
  while (i > 0 || j > 0) {
    const d = i === 0 ? 3 : j === 0 ? 2 : dir[i * (m + 1) + j];
    if (d <= 1) { ops.push({ op: d ? "S" : "=", r: r[i - 1], h: h[j - 1], i: i - 1 }); i--; j--; }
    else if (d === 2) { ops.push({ op: "D", r: r[i - 1], h: "", i: i - 1 }); i--; }
    else { ops.push({ op: "I", r: "", h: h[j - 1], i }); j--; }
  }
  return ops.reverse();
}

// ------------------------------------------------------------ 계산·출력
const pct = (e, n) => (n ? ((e / n) * 100).toFixed(2) : "n/a");
const dist = distance(ref, hyp);
const refNS = [...noSpace(norm(truthRaw))], hypNS = [...noSpace(norm(ocrRaw))];
const distNS = distance(refNS, hypNS);

console.log(`OCR 결과 : ${files[0]} (${hyp.length}자)`);
console.log(`정답     : ${files[1]} (${ref.length}자)`);
if (strips.length) console.log(`제외한 줄 정규식: ${strips.map(String).join(", ")}`);
console.log("");
console.log(`CER (공백 정규화)  : ${pct(dist, ref.length)} %   (편집 거리 ${dist} / 정답 ${ref.length}자)`);
console.log(`CER (공백 무시)    : ${pct(distNS, refNS.length)} %   (편집 거리 ${distNS} / 정답 ${refNS.length}자)`);

const ops = align(ref, hyp);
if (!ops) {
  console.log("\n(글이 길어 틀린 곳 요약은 생략했습니다. 쪽별로 나눠서 재 보세요.)");
  process.exit(0);
}

const kind = (c) => (/\p{Script=Hangul}/u.test(c) ? "한글" : /[0-9]/.test(c) ? "숫자" : /\p{Script=Latin}/u.test(c) ? "라틴" : /\s/.test(c) ? "공백" : "기호");
const vis = (c) => (c === "" ? "∅" : c === " " ? "␣" : c);
const cnt = { S: 0, D: 0, I: 0 };
const byKind = {};
const pairs = new Map();
for (const o of ops) {
  if (o.op !== "I") { const k = kind(o.r); byKind[k] ??= { n: 0, e: 0 }; byKind[k].n++; if (o.op !== "=") byKind[k].e++; }
  if (o.op === "=") continue;
  cnt[o.op]++;
  const key = `${vis(o.r)} → ${vis(o.h)}`;
  pairs.set(key, (pairs.get(key) || 0) + 1);
}
console.log(`\n오류 내역: 치환 ${cnt.S}, 빠짐(삭제) ${cnt.D}, 덧붙음(삽입) ${cnt.I}`);
console.log("정답 글자 종류별 오류(치환+빠짐):");
for (const [k, v] of Object.entries(byKind)) console.log(`  ${k.padEnd(3, "　")} ${String(v.e).padStart(5)} / ${String(v.n).padStart(5)}자  (${pct(v.e, v.n)} %)`);

const top = [...pairs].sort((a, b) => b[1] - a[1]).slice(0, 10);
if (top.length) {
  console.log("자주 틀린 짝 (정답 → OCR, ∅=없음, ␣=공백):");
  for (const [k, v] of top) console.log(`  ${k}  ×${v}`);
}

// 틀린 곳 예시: 오류가 붙어 있는 구간을 묶어 앞뒤 문맥과 함께
if (examples > 0) {
  const spans = [];
  let k = 0;
  while (k < ops.length && spans.length < examples) {
    if (ops[k].op === "=") { k++; continue; }
    let e = k;
    while (e + 1 < ops.length && (ops[e + 1].op !== "=" || (e + 2 < ops.length && ops[e + 2].op !== "="))) e++;
    spans.push([k, e]);
    k = e + 1;
  }
  if (spans.length) console.log(`틀린 곳 예시 (앞 ${spans.length}곳, [정답|OCR]):`);
  for (const [s, e] of spans) {
    const ctxB = ops.slice(Math.max(0, s - 8), s).map((o) => o.r).join("");
    const ctxA = ops.slice(e + 1, e + 9).map((o) => o.r).join("");
    const R = ops.slice(s, e + 1).map((o) => o.r).join(""), H = ops.slice(s, e + 1).map((o) => o.h).join("");
    console.log(`  …${ctxB}[${R || "∅"}|${H || "∅"}]${ctxA}…`);
  }
}
