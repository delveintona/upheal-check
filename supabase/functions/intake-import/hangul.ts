// 한글 문서에서 글자만 꺼낸다 — 라이브러리 없이 (ADR-026). 꺼낸 글은 고치지 않는다.
//   hwpx: zip 안 Contents/section*.xml 의 문단(hp:p)·글자(hp:t)
//   hwp(5.0): OLE 묶음 파일 안 BodyText/Section* 레코드 중 문단 글자(HWPTAG_PARA_TEXT)
// 배포용(암호화) 문서는 읽지 않는다. 그림 속 글자는 없다.

import { inflateRaw, readZip, unescapeXml } from "./zip.ts";

// ---------------------------------------------------------------- hwpx

export async function hwpxText(bytes: Uint8Array): Promise<string> {
  const sections = await readZip(bytes, (n) => /^Contents\/section\d+\.xml$/i.test(n));
  const ordered = [...sections.entries()].sort((a, b) => sectionNo(a[0]) - sectionNo(b[0]));
  return ordered.map(([, xml]) => owpmlText(xml)).join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
}

const sectionNo = (name: string) => Number(name.match(/(\d+)\.xml$/i)?.[1] ?? 0);

// 표 안 문단처럼 문단이 겹쳐 있어도 되게, 태그를 차례로 훑으며 글자(hp:t)만 모으고 문단 끝마다 줄을 바꾼다
function owpmlText(xml: string) {
  let out = "";
  let inText = 0;
  const re = /<(\/?)(?:hp:)?(p|t|tab|lineBreak)\b[^>]*?(\/?)>|<[^>]+>|([^<]+)/g;
  for (const m of xml.matchAll(re)) {
    const [, close, tag, selfClose, text] = m;
    if (text !== undefined) {
      if (inText) out += unescapeXml(text);
    } else if (tag === "t") {
      if (selfClose) continue;
      inText += close ? -1 : 1;
      if (inText < 0) inText = 0;
    } else if (tag === "tab" && inText) out += "\t";
    else if (tag === "lineBreak" && inText) out += "\n";
    else if (tag === "p" && close) out += "\n";
  }
  return out;
}

// ---------------------------------------------------------------- hwp 5.0 (OLE / Compound File)

const FREESECT = 0xffffffff;
const ENDOFCHAIN = 0xfffffffe;

type DirEntry = { name: string; type: number; left: number; right: number; child: number; start: number; size: number };

function readCfb(buf: Uint8Array) {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (v.getUint32(0, true) !== 0xe011cfd0 || v.getUint32(4, true) !== 0xe11ab1a1) throw new Error("hwp 형식이 아닙니다");
  const sectorSize = 1 << v.getUint16(30, true);
  const miniSize = 1 << v.getUint16(32, true);
  const firstDir = v.getUint32(48, true);
  const miniCutoff = v.getUint32(56, true);
  const firstMiniFat = v.getUint32(60, true);
  const numDifat = v.getUint32(72, true);
  let difatSector = v.getUint32(68, true);

  const sectorOffset = (s: number) => (s + 1) * sectorSize;
  const u32 = (off: number) => v.getUint32(off, true);

  // FAT 섹터 목록 (헤더 109개 + DIFAT 사슬)
  const fatSectors: number[] = [];
  for (let i = 0; i < 109; i++) {
    const s = u32(76 + i * 4);
    if (s !== FREESECT) fatSectors.push(s);
  }
  for (let n = 0; n < numDifat && difatSector !== ENDOFCHAIN && difatSector !== FREESECT; n++) {
    const base = sectorOffset(difatSector);
    const per = sectorSize / 4 - 1;
    for (let i = 0; i < per; i++) {
      const s = u32(base + i * 4);
      if (s !== FREESECT) fatSectors.push(s);
    }
    difatSector = u32(base + per * 4);
  }
  const fat: number[] = [];
  for (const s of fatSectors) for (let i = 0; i < sectorSize / 4; i++) fat.push(u32(sectorOffset(s) + i * 4));

  const chain = (start: number, table: number[]) => {
    const out: number[] = [];
    for (let s = start; s !== ENDOFCHAIN && s !== FREESECT && s < table.length && out.length < table.length; s = table[s]) out.push(s);
    return out;
  };
  const readChain = (start: number) => {
    const sectors = chain(start, fat);
    const out = new Uint8Array(sectors.length * sectorSize);
    sectors.forEach((s, i) => out.set(buf.subarray(sectorOffset(s), sectorOffset(s) + sectorSize), i * sectorSize));
    return out;
  };

  // 디렉터리
  const dirBytes = readChain(firstDir);
  const dv = new DataView(dirBytes.buffer);
  const entries: DirEntry[] = [];
  for (let off = 0; off + 128 <= dirBytes.length; off += 128) {
    const nameLen = dv.getUint16(off + 64, true);
    const name = new TextDecoder("utf-16le").decode(dirBytes.subarray(off, off + Math.max(0, nameLen - 2)));
    entries.push({
      name,
      type: dirBytes[off + 66],
      left: dv.getUint32(off + 68, true),
      right: dv.getUint32(off + 72, true),
      child: dv.getUint32(off + 76, true),
      start: dv.getUint32(off + 116, true),
      size: dv.getUint32(off + 120, true),
    });
  }
  const root = entries[0];
  const miniStream = readChain(root.start);
  const miniFat: number[] = [];
  const mfBytes = readChain(firstMiniFat);
  for (let i = 0; i + 4 <= mfBytes.length; i += 4) miniFat.push(new DataView(mfBytes.buffer).getUint32(i, true));

  const readStream = (e: DirEntry) => {
    if (e.size < miniCutoff) {
      const sectors = chain(e.start, miniFat);
      const out = new Uint8Array(sectors.length * miniSize);
      sectors.forEach((s, i) => out.set(miniStream.subarray(s * miniSize, s * miniSize + miniSize), i * miniSize));
      return out.subarray(0, e.size);
    }
    return readChain(e.start).subarray(0, e.size);
  };

  // 한 저장소(storage)의 자식들 — 디렉터리는 이진 트리(left/right)로 이어진다
  const childrenOf = (e: DirEntry) => {
    const out: DirEntry[] = [];
    const walk = (id: number, depth: number) => {
      if (id === FREESECT || id >= entries.length || depth > 64) return;
      const c = entries[id];
      walk(c.left, depth + 1);
      out.push(c);
      walk(c.right, depth + 1);
    };
    walk(e.child, 0);
    return out;
  };

  return { root, childrenOf, readStream };
}

export async function hwpText(bytes: Uint8Array): Promise<string> {
  const { root, childrenOf, readStream } = readCfb(bytes);
  const top = childrenOf(root);
  const header = top.find((e) => e.name === "FileHeader");
  if (!header) throw new Error("hwp 파일 머리를 찾지 못했습니다");
  const h = readStream(header);
  const props = new DataView(h.buffer, h.byteOffset, h.byteLength).getUint32(36, true);
  const compressed = (props & 1) !== 0;
  if (props & 2) throw new Error("암호가 걸린 hwp입니다");
  if (props & 4) throw new Error("배포용 hwp는 읽지 못합니다");

  const body = top.find((e) => e.name === "BodyText");
  if (!body) throw new Error("hwp 본문을 찾지 못했습니다");
  const sections = childrenOf(body)
    .filter((e) => /^Section\d+$/.test(e.name))
    .sort((a, b) => Number(a.name.slice(7)) - Number(b.name.slice(7)));

  const parts: string[] = [];
  for (const s of sections) {
    let data: Uint8Array = readStream(s);
    if (compressed) data = inflateRaw(data);
    parts.push(paraTexts(data));
  }
  return parts.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
}

const HWPTAG_PARA_TEXT = 67;
// 글자 안 제어 문자: 1칸짜리(char)와 8칸짜리(inline·extended — 표·그림 같은 개체 자리)
const CHAR_CONTROLS = new Set([0, 10, 13, 24, 25, 26, 27, 28, 29, 30, 31]);

function paraTexts(data: Uint8Array) {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const lines: string[] = [];
  let p = 0;
  while (p + 4 <= data.length) {
    const head = v.getUint32(p, true);
    const tag = head & 0x3ff;
    let size = head >>> 20;
    p += 4;
    if (size === 0xfff) {
      size = v.getUint32(p, true);
      p += 4;
    }
    if (tag === HWPTAG_PARA_TEXT) {
      let line = "";
      const end = Math.min(p + size, data.length);
      for (let i = p; i + 1 < end; ) {
        const ch = v.getUint16(i, true);
        if (ch >= 32) {
          line += String.fromCharCode(ch);
          i += 2;
        } else if (CHAR_CONTROLS.has(ch)) {
          if (ch === 10) line += "\n";
          i += 2;
        } else {
          if (ch === 9) line += "\t";
          i += 16; // 8글자 크기 개체 자리 건너뜀
        }
      }
      lines.push(line);
    }
    p += size;
  }
  return lines.join("\n");
}
