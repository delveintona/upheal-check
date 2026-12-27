// 파일에서 글자를 꺼낸다 — 꺼낸 글자는 그대로 원문(raw_text)이 된다. 고치거나 요약하지 않는다. (ADR-019)
// 지원: PDF(글자가 든 것) · Word(docx) · 한글(hwp 5.0 · hwpx) · txt · csv. 구글 문서·시트는 드라이브에서 txt·csv로 받아 같은 길로 온다.
// 배포용 hwp·옛 doc는 지원하지 않는다. 스캔본 PDF·사진은 여기서 읽지 않고, 확인 대기 화면이 실무자 브라우저에서 글자 인식한다 (ADR-032).

import { hwpText, hwpxText } from "./hangul.ts";
import { readZip, unescapeXml } from "./zip.ts";

export type Extracted =
  | { ok: true; texts: { label: string; text: string; row?: { h: string; v: string }[] }[] }
  | { ok: false; error: string };

type Kind = "pdf" | "docx" | "hwp" | "hwpx" | "txt" | "csv";

export function kindOf(name: string, mime = ""): Kind | null {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (ext === "pdf" || mime === "application/pdf") return "pdf";
  if (ext === "docx" || mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") return "docx";
  if (ext === "hwp" || mime === "application/x-hwp" || mime === "application/haansofthwp") return "hwp";
  if (ext === "hwpx" || mime === "application/hwp+zip" || mime === "application/haansofthwpx") return "hwpx";
  if (ext === "csv" || mime === "text/csv") return "csv";
  if (ext === "txt" || mime === "text/plain") return "txt";
  return null;
}

export async function extractText(name: string, bytes: Uint8Array, mime = ""): Promise<Extracted> {
  const kind = kindOf(name, mime);
  if (!kind) return { ok: false, error: "지원하지 않는 형식입니다 (PDF·docx·hwp·hwpx·txt·csv만)" };

  try {
    if (kind === "pdf") {
      const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(bytes));
      const { text } = await pdfText(pdf, { mergePages: true });
      if (!text.trim()) return { ok: false, error: "글자가 없는 PDF입니다 (스캔본이면 확인 대기에서 글자 인식으로 읽으세요)" };
      return { ok: true, texts: [{ label: name, text }] };
    }
    if (kind === "docx") {
      const xml = (await readZip(bytes, (n) => n === "word/document.xml")).get("word/document.xml");
      if (xml === undefined) return { ok: false, error: "docx 본문을 찾지 못했습니다" };
      const value = docxText(xml);
      if (!value.trim()) return { ok: false, error: "문서에 글자가 없습니다" };
      return { ok: true, texts: [{ label: name, text: value }] };
    }
    if (kind === "hwp" || kind === "hwpx") {
      const value = kind === "hwp" ? await hwpText(bytes) : await hwpxText(bytes);
      if (!value.trim()) return { ok: false, error: "한글 문서에 글자가 없습니다" };
      return { ok: true, texts: [{ label: name, text: value }] };
    }

    const text = decode(bytes);
    if (!text.trim()) return { ok: false, error: "파일이 비어 있습니다" };
    if (kind === "csv") return { ok: true, texts: csvToTexts(name, text) };
    return { ok: true, texts: [{ label: name, text }] };
  } catch (e) {
    return { ok: false, error: `읽지 못했습니다: ${(e as Error).message}` };
  }
}

// UTF-8이 아니면 한국어 윈도우 기본(EUC-KR/CP949)으로 다시 읽는다.
function decode(bytes: Uint8Array) {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    return new TextDecoder("euc-kr").decode(bytes);
  }
}

// 구글 폼 응답처럼 첫 줄이 질문(열 이름)인 CSV는 한 줄을 인테이크 한 건으로 본다.
// 원문은 "열 이름: 값" 줄로 이어 붙인다 — 값은 받은 그대로.
function csvToTexts(name: string, text: string) {
  const rows = parseCsv(text).filter((r) => r.some((c) => c.trim() !== ""));
  if (rows.length < 2) return [{ label: name, text }];
  const [header, ...body] = rows;
  return body.map((row, i) => ({
    label: `${name} ${i + 1}행`,
    // 빈 칸도 열 순서 그대로 — 제목이 같은 문항을 가리고 응답 화면이 문항별로 읽는다 (ADR-063)
    row: header.map((h, j) => ({ h, v: row[j] ?? "" })),
    text: header
      .map((h, j) => `${h}: ${row[j] ?? ""}`)
      .filter((line) => !/:\s*$/.test(line))
      .join("\n"),
  }));
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text; // BOM 제거
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

// 문단(w:p)은 빈 줄로, 줄바꿈(w:br)·탭(w:tab)은 그대로. 글자(w:t)만 모은다.
function docxText(xml: string) {
  const unescape = unescapeXml;
  const paragraphs = xml.match(/<w:p[\s>][\s\S]*?<\/w:p>|<w:p\/>/g) ?? [];
  return paragraphs
    .map((p) =>
      (p.match(/<w:t(?:\s[^>]*)?>[\s\S]*?<\/w:t>|<w:tab\/>|<w:br\/>|<w:cr\/>/g) ?? [])
        .map((t) => (t === "<w:tab/>" ? "\t" : t === "<w:br/>" || t === "<w:cr/>" ? "\n" : unescape(t.replace(/<[^>]+>/g, ""))))
        .join(""),
    )
    .join("\n\n");
}
