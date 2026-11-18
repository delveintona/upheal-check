// zip 안 파일 읽기 — 라이브러리 없이 zip 목차를 읽고 deflate를 푼다.
// docx(word/document.xml)·hwpx(Contents/section*.xml)가 쓴다.

import { inflateRawSync } from "node:zlib";

// 압축이 끝난 뒤 여분 바이트가 붙어 있어도(hwp 본문) 푼다 — Deno의 DecompressionStream은 여분이 있으면 실패해 node:zlib을 쓴다
export function inflateRaw(data: Uint8Array): Uint8Array {
  return new Uint8Array(inflateRawSync(data));
}

// want에 맞는 항목을 이름 → 글(UTF-8)로 돌려준다
export async function readZip(zip: Uint8Array, want: (name: string) => boolean): Promise<Map<string, string>> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let end = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error("zip 형식이 아닙니다");

  const out = new Map<string, string>();
  const count = view.getUint16(end + 10, true);
  let p = view.getUint32(end + 16, true);
  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const fileName = new TextDecoder().decode(zip.subarray(p + 46, p + 46 + nameLen));
    if (want(fileName)) {
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const data = zip.subarray(start, start + size);
      if (method === 0) out.set(fileName, new TextDecoder().decode(data));
      else if (method === 8) out.set(fileName, new TextDecoder().decode(inflateRaw(data)));
      else throw new Error("지원하지 않는 압축 방식입니다");
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

export function unescapeXml(s: string) {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, "&");
}
