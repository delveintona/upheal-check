// OCR 시험용 가상 샘플 만들기 (아프로/APRO)
// ---------------------------------------------------------------
// 만드는 것 (모두 이 폴더 samples/ocr/ 에 씀):
//   ko-statement-scan.pdf  + .truth.txt  — 한국어 진술서 2쪽, 글자층 없는 이미지 PDF (200dpi 스캔 느낌)
//   en-fr-letter-scan.pdf  + .truth.txt  — 영어·프랑스어 편지 1쪽, 이미지 PDF
//   phone-photo.jpg        + .truth.txt  — 휴대폰으로 찍은 인쇄물 느낌 (기울기·조명 얼룩·잡음)
//
// 내용은 전부 지어낸 가상 자료다. 실존 인물·기관·주소·번호를 넣지 않는다 (CLAUDE.md).
//
// 쓰는 법 (저장소 루트에서, Windows):
//   node samples/ocr/make-samples.mjs "$(pwd)"
//   node samples/ocr/make-samples.mjs "$(pwd)" --long 30   ← 30쪽짜리 진술서 PDF도 함께 (메모리 시험용, 커밋하지 않음)
// 필요한 것: 프로젝트 node_modules 의 next (next/og 의 ImageResponse 로 글자를 그림),
//   Windows 글꼴 C:/Windows/Fonts (HANBatang, 맑은 고딕, Times New Roman),
//   JPEG 인코딩은 Windows PowerShell 의 System.Drawing (없으면 PDF 는 Flate 무손실 회색조로 대체,
//   사진은 PNG 로 저장). 새 의존성은 없다.
// 같은 시드라 다시 돌려도 같은 그림이 나온다 (JPEG 인코더 차이는 제외).

import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync, unlinkSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import zlib from "node:zlib";

const project = (process.argv[2] || process.cwd()).replace(/\\/g, "/");
const require = createRequire(project + "/package.json");
const React = require("react");
const { ImageResponse } = await import("file:///" + project + "/node_modules/next/dist/compiled/@vercel/og/index.node.js");
const h = React.createElement;
const OUT = project + "/samples/ocr";
const FONTS = "C:/Windows/Fonts";
mkdirSync(OUT, { recursive: true });

// ---------------------------------------------------------------- 원고 (정답 텍스트의 원본)
// 줄바꿈은 그림의 줄바꿈과 똑같다. 첫 글자가 '#'이면 제목(가운데·굵게), '>'이면 오른쪽 정렬.
const KO_PAGES = [
  [
    "# 진 술 서",
    "",
    "사건번호: 가상-2026-0117",
    "신청인: 가나다 (가명, 가상 인물)",
    "국적: A국   성별: 남   생년월일: 1991. 4. 12.",
    "작성일: 2026년 10월 2일",
    "",
    "1. 출신 배경",
    "저는 A국 북부 B주 C시에서 태어나 자랐습니다. 아버지는",
    "작은 식료품점을 운영하였고, 어머니는 초등학교 교사였습니다.",
    "저는 2013년 C시 국립대학교 경영학과를 졸업한 뒤 지역 신문사",
    "D일보에서 사진기자로 약 6년간 근무하였습니다.",
    "",
    "2. 박해의 계기",
    "2019년 11월 3일, C시 중앙광장에서 열린 선거 부정 규탄 집회를",
    "취재하였습니다. 그날 경찰이 시위대를 강제로 해산하는 장면을",
    "촬영하였고, 사진 12장이 다음 날 D일보 1면에 실렸습니다.",
    "기사가 나간 뒤 일주일 동안 신원을 알 수 없는 사람들에게서",
    "\"사진을 지우지 않으면 가족이 다칠 것\"이라는 전화를 세 차례",
    "받았습니다.",
    "",
    "2020년 2월 17일 새벽 4시경, 사복 차림의 남성 4명이 집에 찾아와",
    "저를 E구역 경찰서로 데려갔습니다. 저는 그곳에서 5일 동안",
    "구금되었고, 사진 원본과 취재원의 이름을 대라는 요구를",
    "받았습니다. 거부하자 조사관은 저를 때리고 잠을 재우지",
    "않았습니다. 왼쪽 손목과 갈비뼈를 다쳤으며, 석방된 뒤",
    "F병원에서 치료를 받았습니다(진단서 사본 첨부 예정).",
  ],
  [
    "3. 출국 경위",
    "석방 후에도 매주 월요일 경찰서에 출석하라는 명령을 받았고,",
    "신문사는 2020년 5월 저를 해고하였습니다. 2021년 8월에는",
    "동료 기자 한 명이 실종되었다는 소식을 들었습니다. 더 이상",
    "안전하지 않다고 판단하여, 2022년 1월 9일 브로커에게 미화",
    "3,500달러를 주고 G국을 거쳐 출국하였습니다.",
    "",
    "2022년 1월 21일 대한민국에 단기방문(C-3) 자격으로 입국하였고,",
    "같은 해 3월 15일 출입국·외국인청에 난민인정 신청을 하였습니다.",
    "1차 면접은 2023년 6월 28일에 있었으나, 통역이 제 말을 정확히",
    "옮기지 못해 일부 진술이 다르게 기록되었습니다.",
    "",
    "4. 귀국 시 우려",
    "A국에 돌아가면 공항에서 바로 체포될 가능성이 높습니다.",
    "2024년 3월, 어머니가 전화로 \"경찰이 아직도 너를 찾는다\"고",
    "알려 주셨습니다. 형은 2025년 여름 조사를 받은 뒤 직장을",
    "잃었습니다.",
    "",
    "5. 첨부 자료(예정)",
    "- D일보 기사 사본 1부 (2019. 11. 4.)",
    "- F병원 진단서 사본 1부",
    "- 경찰서 출석 명령서 사진 2장",
    "",
    "위 내용은 모두 사실이며, 기억나는 대로 성실하게 적었습니다.",
    "",
    "> 2026년 10월 2일",
    "> 신청인 가나다 (서명)",
    "",
    "※ 이 문서는 OCR 시험용으로 지어낸 가상 자료입니다.",
  ],
];

const ENFR_LINES = [
  "# Example Community Association",
  "14 Harbor Lane, Z City, Country A (fictional address)",
  "",
  "> Z City, 18 September 2026",
  "",
  "To the Refugee Status Determination Officer",
  "Re: Letter of support for Mr. X. Doe (fictional applicant, file FIC-2026-042)",
  "",
  "Dear Officer,",
  "",
  "I am writing on behalf of the Example Community Association, a small",
  "volunteer group that has supported newcomers in Z City since 2015. We",
  "have known the applicant since March 2023, when he began attending our",
  "weekly language class. He has attended 41 of 48 sessions and helps new",
  "members fill in forms.",
  "",
  "He told us that he left his home country after receiving threats for his",
  "work with a local radio station. We cannot verify these events ourselves,",
  "but his account has remained consistent in every conversation we have had.",
  "",
  "Version française",
  "",
  "Madame, Monsieur,",
  "",
  "Notre association connaît le demandeur depuis mars 2023. Il participe",
  "régulièrement à nos ateliers de français et s'est porté volontaire pour",
  "accueillir les nouveaux arrivants. Il nous a expliqué qu'il a quitté son",
  "pays après avoir reçu des menaces liées à son travail de journaliste à la",
  "radio « Voix du Nord » (nom fictif). Nous ne pouvons pas vérifier ces",
  "faits, mais son récit est resté cohérent et précis.",
  "",
  "Nous restons à votre disposition pour tout renseignement complémentaire.",
  "Veuillez agréer, Madame, Monsieur, l'expression de nos salutations",
  "distinguées.",
  "",
  "Jane Example",
  "Coordinator / Coordinatrice",
  "Tel. +00 000 0000 (fictional)",
  "",
  "Note: this letter is fictional test material for OCR. / Document fictif.",
];

const PHOTO_LINES = [
  "# [가상] 상담 예약 안내 / Appointment Notice",
  "",
  "예약번호 / No.: TEST-0921",
  "이름 / Name: 가상 인물 (Fictional Person)",
  "날짜 / Date: 2026년 11월 20일 (금) 14:30",
  "장소 / Place: H시 I구 가상로 12, 3층 상담실",
  "",
  "준비물 / What to bring",
  "1. 신분 확인 서류 (사본 가능) / ID document (copy is fine)",
  "2. 출입국 관련 서류 / Immigration papers",
  "3. 진단서 등 증빙 자료 / Medical or other evidence",
  "",
  "통역이 필요하면 미리 알려 주세요.",
  "Please tell us in advance if you need an interpreter.",
  "",
  "문의 / Contact: 000-0000-0000",
  "",
  "※ 이 안내문은 OCR 시험용 가상 자료입니다.",
  "This notice is fictional test material.",
];

// 정답 텍스트: 표시용 기호(#, >)를 뗀 원문 그대로
const plain = (lines) => lines.map((l) => l.replace(/^[#>] /, "")).join("\n");

// ---------------------------------------------------------------- 글자 → PNG (next/og)
async function renderPage(lines, { width, height, margin, fontSize, lineHeight, family, fonts, pageNo }) {
  const rows = lines.map((l, i) => {
    const title = l.startsWith("# ");
    const right = l.startsWith("> ");
    const text = l.replace(/^[#>] /, "");
    return h(
      "div",
      {
        key: i,
        style: {
          display: "flex",
          justifyContent: title ? "center" : right ? "flex-end" : "flex-start",
          height: Math.round(fontSize * lineHeight * (title ? 1.6 : 1)),
          alignItems: "center",
          fontSize: title ? Math.round(fontSize * 1.5) : fontSize,
          fontWeight: title ? 700 : 400,
          whiteSpace: "pre",
        },
      },
      text || " ",
    );
  });
  if (pageNo) {
    rows.push(h("div", { key: "pn", style: { position: "absolute", bottom: Math.round(margin * 0.6), left: 0, width, display: "flex", justifyContent: "center", fontSize: Math.round(fontSize * 0.85) } }, pageNo));
  }
  const tree = h(
    "div",
    { style: { width, height, display: "flex", flexDirection: "column", background: "#ffffff", color: "#111111", fontFamily: family, padding: margin, position: "relative" } },
    ...rows,
  );
  const res = new ImageResponse(tree, { width, height, fonts });
  return decodePng(Buffer.from(await res.arrayBuffer()));
}

// ---------------------------------------------------------------- PNG 읽기/쓰기 (zlib만 사용)
function decodePng(buf) {
  let p = 8, width, height, depth, ctype;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString("latin1", p + 4, p + 8);
    const data = buf.subarray(p + 8, p + 8 + len);
    if (type === "IHDR") { width = data.readUInt32BE(0); height = data.readUInt32BE(4); depth = data[8]; ctype = data[9]; if (data[12]) throw new Error("interlaced PNG 미지원"); }
    else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    p += 12 + len;
  }
  if (depth !== 8) throw new Error("8bit PNG만 지원");
  const ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[ctype];
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * ch, px = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? px[dst + x - ch] : 0, b = y ? px[dst - stride + x] : 0, c = x >= ch && y ? px[dst - stride + x - ch] : 0;
      let v = raw[src + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[dst + x] = v & 255;
    }
  }
  // 회색조 Float32 로 변환 (흰 배경 위 알파 합성)
  const g = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    let r, gg, b, a = 255;
    if (ch === 1) r = gg = b = px[i];
    else if (ch === 2) { r = gg = b = px[i * 2]; a = px[i * 2 + 1]; }
    else { r = px[i * ch]; gg = px[i * ch + 1]; b = px[i * ch + 2]; if (ch === 4) a = px[i * 4 + 3]; }
    const lum = 0.299 * r + 0.587 * gg + 0.114 * b;
    g[i] = (lum * a + 255 * (255 - a)) / 255;
  }
  return { width, height, g };
}

const CRC = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
function crc32(b) { let c = -1; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(type, data) {
  const t = Buffer.from(type, "latin1"), len = Buffer.alloc(4), crc = Buffer.alloc(4);
  len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}
function encodePng(width, height, ch, bytes) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = ch === 1 ? 0 : 2;
  const stride = width * ch, raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) bytes.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

// ---------------------------------------------------------------- 스캔·사진 효과
let seed = 20261106;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const gauss = () => { let u = 0, v = 0; while (!u) u = rand(); v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

// 회전(도) — 역사상 + 쌍선형 보간, 바깥은 bg
function rotate(img, deg, bg) {
  const { width: w, height: hh, g } = img, out = new Float32Array(w * hh);
  const r = (deg * Math.PI) / 180, cs = Math.cos(r), sn = Math.sin(r), cx = w / 2, cy = hh / 2;
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    const dx = x - cx, dy = y - cy, sx = cs * dx + sn * dy + cx, sy = -sn * dx + cs * dy + cy;
    const x0 = Math.floor(sx), y0 = Math.floor(sy);
    if (x0 < 0 || y0 < 0 || x0 >= w - 1 || y0 >= hh - 1) { out[y * w + x] = bg; continue; }
    const fx = sx - x0, fy = sy - y0, i = y0 * w + x0;
    out[y * w + x] = (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + w] * (1 - fx) + g[i + w + 1] * fx) * fy;
  }
  return { width: w, height: hh, g: out };
}
// 3x3 가중 흐림 (인쇄·스캔 번짐)
function blur(img, k = 0.6) {
  const { width: w, height: hh, g } = img, out = new Float32Array(g);
  for (let y = 1; y < hh - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const n = (g[i - 1] + g[i + 1] + g[i - w] + g[i + w]) / 4;
    out[i] = g[i] * (1 - k * 0.5) + n * k * 0.5;
  }
  return { width: w, height: hh, g: out };
}
// 스캔: 종이 바탕 톤, 잡음, 먼지 점
function scanLook(img, deg) {
  const paper = 244;
  let im = img;
  for (let i = 0; i < im.g.length; i++) im.g[i] = 18 + (im.g[i] / 255) * (paper - 18); // 잉크 18, 종이 244
  im = rotate(im, deg, paper);
  im = blur(im, 0.7);
  const { width: w, height: hh, g } = im;
  for (let i = 0; i < g.length; i++) g[i] += gauss() * 3.5;
  for (let s = 0; s < 140; s++) { // 먼지·얼룩 점
    const x = Math.floor(rand() * w), y = Math.floor(rand() * hh), r = 1 + Math.floor(rand() * 2.5), v = 60 + rand() * 120;
    for (let yy = -r; yy <= r; yy++) for (let xx = -r; xx <= r; xx++) if (xx * xx + yy * yy <= r * r && y + yy >= 0 && y + yy < hh && x + xx >= 0 && x + xx < w) g[(y + yy) * w + x + xx] = Math.min(g[(y + yy) * w + x + xx], v);
  }
  const bytes = Buffer.alloc(w * hh);
  for (let i = 0; i < g.length; i++) bytes[i] = Math.max(0, Math.min(255, Math.round(g[i])));
  return { width: w, height: hh, ch: 1, bytes };
}
// 휴대폰 사진: 책상 위 종이, 기울기, 조명 얼룩(한쪽 어둡고 그림자), 따뜻한 색, 잡음
function photoLook(page, W, H, deg) {
  const { width: pw, height: ph, g: pg } = page;
  const r = (deg * Math.PI) / 180, cs = Math.cos(r), sn = Math.sin(r);
  const scale = 0.9 * Math.min(W / pw, H / ph); // 종이를 화면의 90% 크기로
  const cx = W / 2 + 10, cy = H / 2 - 6;
  const bytes = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // 사진 좌표 → 종이 좌표
    const dx = (x - cx) / scale, dy = (y - cy) / scale;
    const sx = cs * dx + sn * dy + pw / 2, sy = -sn * dx + cs * dy + ph / 2;
    let R, G, B;
    if (sx >= 0 && sy >= 0 && sx < pw - 1 && sy < ph - 1) {
      const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0, i = y0 * pw + x0;
      const v = (pg[i] * (1 - fx) + pg[i + 1] * fx) * (1 - fy) + (pg[i + pw] * (1 - fx) + pg[i + pw + 1] * fx) * fy;
      const t = 30 + (v / 255) * 205; // 잉크 30, 종이 235
      R = t * 1.0; G = t * 0.97; B = t * 0.9;
    } else { // 나무 책상 느낌의 어두운 갈색 + 결
      const grain = Math.sin(y * 0.05 + Math.sin(x * 0.01) * 3) * 8;
      R = 92 + grain; G = 66 + grain * 0.8; B = 45 + grain * 0.6;
    }
    // 조명: 왼쪽 위 밝고 오른쪽 아래 어두움 + 비네팅 + 손 그림자(오른쪽 아래 타원)
    const nx = x / W, ny = y / H;
    let L = 1.08 - 0.35 * (0.6 * nx + 0.4 * ny);
    const vd = Math.hypot(nx - 0.5, ny - 0.5); L *= 1 - 0.35 * vd * vd;
    const sd = Math.hypot((nx - 0.85) / 0.25, (ny - 0.92) / 0.18); if (sd < 1) L *= 0.78 + 0.22 * sd;
    const n = gauss() * 5;
    bytes[(y * W + x) * 3] = Math.max(0, Math.min(255, Math.round(R * L + n)));
    bytes[(y * W + x) * 3 + 1] = Math.max(0, Math.min(255, Math.round(G * L + n)));
    bytes[(y * W + x) * 3 + 2] = Math.max(0, Math.min(255, Math.round(B * L + n * 1.2)));
  }
  // 살짝 초점 흐림 (가로세로 1px 평균)
  const out = Buffer.from(bytes);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) for (let c = 0; c < 3; c++) {
    const i = (y * W + x) * 3 + c;
    out[i] = Math.round(bytes[i] * 0.6 + (bytes[i - 3] + bytes[i + 3] + bytes[i - W * 3] + bytes[i + W * 3]) * 0.1);
  }
  return { width: W, height: H, ch: 3, bytes: out };
}

// ---------------------------------------------------------------- JPEG (PowerShell System.Drawing)
function toJpeg(img, quality) {
  const tmp = join(tmpdir(), `apro-ocr-${process.pid}-${Math.floor(rand() * 1e9)}`);
  writeFileSync(tmp + ".png", encodePng(img.width, img.height, img.ch, img.bytes));
  const ps = [
    "Add-Type -AssemblyName System.Drawing",
    `$img=[System.Drawing.Image]::FromFile('${tmp}.png')`,
    "$codec=[System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }",
    "$ep=New-Object System.Drawing.Imaging.EncoderParameters(1)",
    `$ep.Param[0]=New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]${quality})`,
    `$img.Save('${tmp}.jpg',$codec,$ep)`,
    "$img.Dispose()",
  ].join("; ");
  try {
    execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], { stdio: "pipe" });
    return readFileSync(tmp + ".jpg");
  } catch (e) {
    console.warn("JPEG 인코딩 실패 → 무손실 대체:", String(e.message).split("\n")[0]);
    return null;
  } finally {
    for (const f of [tmp + ".png", tmp + ".jpg"]) if (existsSync(f)) unlinkSync(f);
  }
}
function jpegInfo(j) { // SOF 마커에서 크기·채널 수
  let p = 2;
  while (p < j.length) {
    const m = j[p + 1], len = j.readUInt16BE(p + 2);
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { height: j.readUInt16BE(p + 5), width: j.readUInt16BE(p + 7), comps: j[p + 9] };
    p += 2 + len;
  }
  throw new Error("JPEG SOF 없음");
}

// ---------------------------------------------------------------- 이미지 전용 PDF 쓰기 (글자층 없음)
// 각 쪽 = 이미지 XObject 1개를 쪽 전체에 그리는 것뿐. 텍스트 연산자(BT/Tj)·글꼴 없음.
function writeImagePdf(file, pages, dpi) {
  const objs = []; // 1: Catalog, 2: Pages, 그 뒤로 쪽마다 Page, Contents, Image
  const add = (b) => { objs.push(b); return objs.length; };
  add(null); add(null);
  const kids = [];
  for (const pg of pages) {
    const wPt = (pg.width / dpi) * 72, hPt = (pg.height / dpi) * 72;
    let imgObj;
    if (pg.jpeg) {
      const info = jpegInfo(pg.jpeg);
      const cs = info.comps === 1 ? "/DeviceGray" : info.comps === 3 ? "/DeviceRGB" : "/DeviceCMYK";
      imgObj = streamObj(`<< /Type /XObject /Subtype /Image /Width ${info.width} /Height ${info.height} /ColorSpace ${cs} /BitsPerComponent 8 /Filter /DCTDecode`, pg.jpeg);
    } else {
      const cs = pg.ch === 1 ? "/DeviceGray" : "/DeviceRGB";
      imgObj = streamObj(`<< /Type /XObject /Subtype /Image /Width ${pg.width} /Height ${pg.height} /ColorSpace ${cs} /BitsPerComponent 8 /Filter /FlateDecode`, zlib.deflateSync(pg.bytes, { level: 9 }));
    }
    const imgId = add(imgObj);
    const content = Buffer.from(`q\n${wPt.toFixed(2)} 0 0 ${hPt.toFixed(2)} 0 0 cm\n/Im0 Do\nQ\n`, "latin1");
    const cId = add(streamObj("<<", content));
    const pId = add(Buffer.from(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt.toFixed(2)} ${hPt.toFixed(2)}] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${cId} 0 R >>`, "latin1"));
    kids.push(pId);
  }
  objs[0] = Buffer.from("<< /Type /Catalog /Pages 2 0 R >>", "latin1");
  objs[1] = Buffer.from(`<< /Type /Pages /Kids [${kids.map((k) => k + " 0 R").join(" ")}] /Count ${kids.length} >>`, "latin1");
  const parts = [Buffer.from("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n", "latin1")];
  const offsets = [];
  let pos = parts[0].length;
  objs.forEach((b, i) => {
    const head = Buffer.from(`${i + 1} 0 obj\n`, "latin1"), tail = Buffer.from("\nendobj\n", "latin1");
    offsets.push(pos);
    parts.push(head, b, tail);
    pos += head.length + b.length + tail.length;
  });
  let xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) xref += String(o).padStart(10, "0") + " 00000 n \n";
  xref += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info << /Title (APRO OCR test sample - fictional) /Producer (samples/ocr/make-samples.mjs) >> >>\nstartxref\n${pos}\n%%EOF\n`;
  parts.push(Buffer.from(xref, "latin1"));
  writeFileSync(file, Buffer.concat(parts));
}
function streamObj(dictOpen, data) {
  return Buffer.concat([Buffer.from(`${dictOpen} /Length ${data.length} >>\nstream\n`, "latin1"), data, Buffer.from("\nendstream", "latin1")]);
}

// ---------------------------------------------------------------- 실행
const font = (file, name, weight) => ({ name, data: readFileSync(`${FONTS}/${file}`), weight, style: "normal" });
const DPI = 200, A4W = Math.round(8.27 * DPI), A4H = Math.round(11.69 * DPI); // 1654 x 2338

async function makeScanPdf(name, pagesLines, opt, angles) {
  const pages = [];
  for (let i = 0; i < pagesLines.length; i++) {
    const t0 = Date.now();
    const pageNo = pagesLines.length > 1 ? `- ${i + 1} / ${pagesLines.length} -` : null;
    const img = await renderPage(pagesLines[i], { ...opt, width: A4W, height: A4H, pageNo });
    const scan = scanLook(img, angles[i]);
    const jpeg = toJpeg(scan, 78);
    pages.push({ ...scan, jpeg });
    console.log(`${name} p${i + 1}: ${scan.width}x${scan.height} ${jpeg ? "JPEG " + jpeg.length + "B" : "Flate"} (${Date.now() - t0}ms)`);
  }
  writeImagePdf(`${OUT}/${name}.pdf`, pages, DPI);
  // 정답: 쪽 사이 빈 줄, 쪽 번호 줄 포함
  const pageTruths = pagesLines.map((ls, i) => plain(ls) + (pagesLines.length > 1 ? `\n\n- ${i + 1} / ${pagesLines.length} -` : ""));
  writeFileSync(`${OUT}/${name}.truth.txt`, pageTruths.join("\n\n") + "\n", "utf8");
  return { pages, pageTruths };
}

const batang = [font("HANBatang.ttf", "HANBatang", 400), font("HANBatangB.ttf", "HANBatang", 700)];
const ko = await makeScanPdf("ko-statement-scan", KO_PAGES, { margin: 170, fontSize: 30, lineHeight: 1.75, family: "HANBatang", fonts: batang }, [0.45, -0.35]);

// --long N : 메모리·최대 쪽수 시험용으로 진술서 2쪽을 되풀이한 N쪽 PDF 도 만든다 (기본은 안 만듦, 저장소에 올리지 않음)
const longIdx = process.argv.indexOf("--long");
if (longIdx > 0) {
  const n = Math.max(1, Math.min(100, Number(process.argv[longIdx + 1]) || 30));
  const pages = Array.from({ length: n }, (_, i) => ko.pages[i % ko.pages.length]);
  writeImagePdf(`${OUT}/ko-statement-scan-${n}p.pdf`, pages, DPI);
  const truth = Array.from({ length: n }, (_, i) => ko.pageTruths[i % ko.pageTruths.length]).join("\n\n");
  writeFileSync(`${OUT}/ko-statement-scan-${n}p.truth.txt`, truth + "\n", "utf8");
  console.log(`ko-statement-scan-${n}p.pdf: ${n}쪽`);
}

const times = [font("times.ttf", "Times", 400), font("timesbd.ttf", "Times", 700)];
await makeScanPdf("en-fr-letter-scan", [ENFR_LINES], { margin: 170, fontSize: 33, lineHeight: 1.5, family: "Times", fonts: times }, [-0.6]);

{
  const malgun = [font("malgun.ttf", "Malgun", 400), font("malgunbd.ttf", "Malgun", 700)];
  const page = await renderPage(PHOTO_LINES, { width: 1240, height: 1754, margin: 110, fontSize: 34, lineHeight: 1.7, family: "Malgun", fonts: malgun });
  const photo = photoLook(page, 1500, 2000, 3.2);
  const jpeg = toJpeg(photo, 85);
  if (jpeg) writeFileSync(`${OUT}/phone-photo.jpg`, jpeg);
  else writeFileSync(`${OUT}/phone-photo.png`, encodePng(photo.width, photo.height, 3, photo.bytes));
  writeFileSync(`${OUT}/phone-photo.truth.txt`, plain(PHOTO_LINES) + "\n", "utf8");
  console.log(`phone-photo: 1500x2000 ${jpeg ? "JPEG " + jpeg.length + "B" : "PNG"}`);
}
console.log("완료:", OUT);
