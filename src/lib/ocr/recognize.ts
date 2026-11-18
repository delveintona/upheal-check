// 브라우저 글자 인식(OCR) 엔진 (ADR-032). 실무자 브라우저 안에서만 돈다 — 파일·글자를 외부로 보내지 않는다.
// Tesseract(tesseract.js)로 글자를 읽고, 스캔 PDF는 pdf.js(pdfjs-dist)로 쪽마다 그림으로 그려 읽는다.
// 엔진·언어 자료·pdf.js 일꾼은 앱이 직접 내준다(public/ocr/, scripts/copy-ocr-assets.mjs). 실행 중 CDN 없음.
// 인식된 글은 그대로 돌려준다 — 고치거나 다듬지 않는다(원문 원칙).
import type { OcrLang, OcrLine, OcrPage, OcrProgress, OcrResult, RecognizeOptions } from "./types";

const ASSETS = "/ocr";
const DEFAULT_MAX_PAGES = 30;
const PDF_DPI = 300; // 스캔 PDF를 그릴 해상도
const MAX_SIDE = 4000; // 그림 한 변 최대 픽셀 (메모리·속도)
const MAX_PIXELS = 12_000_000; // 그림 넓이 최대 픽셀 (iOS 사파리 캔버스 한도 16.7M보다 작게)

const IMAGE_EXT = /\.(png|jpe?g|webp)$/i;
const IMAGE_MIME = /^image\/(png|jpeg|webp)$/i;

function isPdf(name: string, mimeType?: string): boolean {
  return /\.pdf$/i.test(name) || mimeType?.toLowerCase() === "application/pdf";
}

// 글자 인식으로 읽을 수 있는 파일인지 (PDF·PNG·JPG·WEBP)
export function isOcrCandidate(name: string, mimeType?: string): boolean {
  return isPdf(name, mimeType) || IMAGE_EXT.test(name) || IMAGE_MIME.test(mimeType ?? "");
}

// 사건 "언어" 칸 값 → 인식 언어. 값은 "한국어", "영어/한국어"처럼 여럿일 수 있다(classify.ts suggestLanguage).
// 시트 코드(ko·en·fr, ADR-024)도 받는다. 지원하지 않는 언어만 있거나 비었으면 한국어+영어.
const LANG_MAP: Record<string, OcrLang> = {
  한국어: "kor",
  영어: "eng",
  프랑스어: "fra",
  ko: "kor",
  kor: "kor",
  en: "eng",
  eng: "eng",
  fr: "fra",
  fra: "fra",
};

export function langsFor(language: string | null): OcrLang[] {
  const found: OcrLang[] = [];
  for (const part of (language ?? "").split(/[/,·+\s]+/)) {
    const lang = LANG_MAP[part.trim().toLowerCase()] ?? LANG_MAP[part.trim()];
    if (lang && !found.includes(lang)) found.push(lang);
  }
  // 언어 칸이 비었거나 모르는 언어면 한국어만 — 영어를 함께 켜면 한글을 라틴 글자로 잘못 읽는 일이 늘고 느려진다(가상 표본 측정)
  return found.length > 0 ? found : ["kor"];
}

function abortError(): DOMException {
  return new DOMException("글자 인식을 취소했습니다", "AbortError");
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw abortError();
}

// 취소되면 기다리던 일을 버리고 바로 AbortError로 끝낸다 (일꾼은 finally에서 끈다)
function abortable<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  throwIfAborted(signal);
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (v) => {
        signal.removeEventListener("abort", onAbort);
        resolve(v);
      },
      (e) => {
        signal.removeEventListener("abort", onAbort);
        reject(e);
      },
    );
  });
}

// 그림 크기를 한도 안으로 줄이는 배율 (늘리지는 않는다)
function fitScale(width: number, height: number): number {
  return Math.min(1, MAX_SIDE / Math.max(width, height), Math.sqrt(MAX_PIXELS / (width * height)));
}

function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("그림을 만들지 못했습니다"))), "image/png");
  });
}

// 캔버스 메모리를 바로 돌려준다 (다음 쪽 전에)
function release(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}

type Tesseract = typeof import("tesseract.js");
type TessWorker = Awaited<ReturnType<Tesseract["createWorker"]>>;
type TessPage = Awaited<ReturnType<TessWorker["recognize"]>>["data"];

// Tesseract 결과 → 쪽. 줄 글은 Tesseract가 붙인 줄 끝 "\n"만 떼고 그대로 둔다.
function toPage(page: number, data: TessPage): OcrPage {
  const lines: OcrLine[] = [];
  for (const block of data.blocks ?? []) {
    for (const para of block.paragraphs) {
      for (const line of para.lines) {
        lines.push({
          text: line.text.replace(/\r?\n$/, ""),
          words: line.words.map((w) => ({ text: w.text, confidence: w.confidence })),
        });
      }
    }
  }
  return { page, text: lines.map((l) => l.text).join("\n"), lines, confidence: data.confidence };
}

// 일꾼 하나 만들기. 실패해도 브라우저 Worker를 끌 수 있게 만들어진 Worker를 붙잡아 둔다
// (tesseract.js는 초기화 중 실패하면 Worker를 남기거나 약속이 끝나지 않는 경우가 있다).
async function startWorker(T: Tesseract, langs: OcrLang[], signal: AbortSignal | undefined, onSpawn: (w: Worker) => void): Promise<TessWorker> {
  const origin = window.location.origin;
  let fail: (e: unknown) => void = () => {};
  const failed = new Promise<never>((_, reject) => (fail = reject));

  // createWorker는 첫 await 전에 동기로 new Worker()를 부른다 — 그 순간만 Worker를 바꿔 붙잡는다
  const Native = window.Worker;
  window.Worker = class extends Native {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options);
      onSpawn(this);
    }
  };
  let creating: Promise<TessWorker>;
  try {
    creating = T.createWorker(langs, T.OEM.LSTM_ONLY, {
      workerPath: `${origin}${ASSETS}/tesseract/worker.min.js`,
      corePath: `${origin}${ASSETS}/tesseract/core`, // 폴더 — 기기(SIMD 지원)에 맞는 LSTM 엔진을 고른다
      langPath: `${origin}${ASSETS}/lang`,
      gzip: true,
      cacheMethod: "none", // 언어 자료를 기기(IndexedDB)에 따로 저장하지 않는다 — 브라우저 HTTP 캐시만
      workerBlobURL: false, // 같은 사이트 주소로 일꾼을 띄운다
      errorHandler: (e: unknown) => fail(e instanceof Error ? e : new Error(String(e))),
    });
  } finally {
    window.Worker = Native;
  }
  const worker = await abortable(Promise.race([creating, failed]), signal);
  // 낱말 사이 띄어쓰기를 Tesseract가 본 그대로 둔다. 기본값이면 한글 음절 사이에 빈칸이 끼어든다
  // ("사 건 번호"). 가상 표본(samples/ocr/ko-statement-scan.pdf)에서 한국어 CER 36.5% → 13.7%. 글을 고치는 설정이 아니다.
  await abortable(worker.setParameters({ preserve_interword_spaces: "1" }), signal);
  return worker;
}

// pdf.js는 처음 쓸 때 한 번만 일꾼 주소를 정한다
let pdfjsReady: Promise<typeof import("pdfjs-dist")> | null = null;
function loadPdfjs() {
  pdfjsReady ??= import("pdfjs-dist/legacy/build/pdf.mjs").then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = `${ASSETS}/pdfjs/pdf.worker.min.mjs`;
    return pdfjs;
  });
  return pdfjsReady;
}

// 파일 하나(PDF 또는 그림)를 읽는다. 쪽마다 그림 → 인식 → 그림 메모리 해제. 일꾼은 끝나면(실패·취소 포함) 늘 끈다.
// 글자 배치 → Tesseract 쪽 나누기 방식. SINGLE_COLUMN(4) = 크기가 다른 글이 한 단으로 이어진 문서, SINGLE_BLOCK(6) = 한 덩어리 글
function psmFor(T: Tesseract, layout: RecognizeOptions["layout"], pdf: boolean) {
  const mode = !layout || layout === "auto" ? (pdf ? "document" : "block") : layout;
  return mode === "document" ? T.PSM.SINGLE_COLUMN : T.PSM.SINGLE_BLOCK;
}

export async function recognizeFile(file: Blob, name: string, opts: RecognizeOptions): Promise<OcrResult> {
  const { langs, signal, onProgress } = opts;
  const maxPages = Math.max(1, opts.maxPages ?? DEFAULT_MAX_PAGES);
  const progress = (p: OcrProgress) => onProgress?.(p);
  throwIfAborted(signal);

  let tess: TessWorker | null = null;
  let spawned: Worker | null = null;
  let pdfTask: { destroy(): Promise<void> } | null = null;

  try {
    // CJS 꾸러미라 번들러에 따라 default 안에 들어올 수 있다
    const mod = await abortable(import("tesseract.js"), signal);
    const T = ((mod as { default?: Tesseract }).default ?? mod) as Tesseract;

    if (isPdf(name, file.type)) {
      const pdfjs = await abortable(loadPdfjs(), signal);
      const task = pdfjs.getDocument({
        data: new Uint8Array(await file.arrayBuffer()),
        wasmUrl: `${ASSETS}/pdfjs/wasm/`,
        cMapUrl: `${ASSETS}/pdfjs/cmaps/`,
        cMapPacked: true,
        standardFontDataUrl: `${ASSETS}/pdfjs/standard_fonts/`,
        iccUrl: `${ASSETS}/pdfjs/iccs/`,
        enableXfa: false,
      });
      pdfTask = task;
      const doc = await abortable(task.promise, signal).catch((e: unknown) => {
        if (e instanceof Error && e.name === "PasswordException") throw new Error("암호가 걸린 PDF는 읽을 수 없습니다");
        throw e;
      });
      const totalPages = doc.numPages;
      const count = Math.min(totalPages, maxPages);

      progress({ stage: "load", page: 0, pages: count });
      tess = await startWorker(T, langs, signal, (w) => (spawned = w));
      await abortable(tess.setParameters({ tessedit_pageseg_mode: psmFor(T, opts.layout, true) }), signal);

      const pages: OcrPage[] = [];
      for (let n = 1; n <= count; n++) {
        throwIfAborted(signal);
        progress({ stage: "render", page: n, pages: count });
        const page = await abortable(doc.getPage(n), signal);
        const base = page.getViewport({ scale: 1 }); // 1 = 72dpi
        const scale = (PDF_DPI / 72) * fitScale((base.width * PDF_DPI) / 72, (base.height * PDF_DPI) / 72);
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        let png: Blob;
        try {
          // "print"로 그린다 — 화면용(display)은 requestAnimationFrame을 써서, 다른 탭으로 옮기면 멈춘다
          const render = page.render({ canvas, viewport, intent: "print" });
          await abortable(render.promise, signal).catch((e) => {
            render.cancel();
            throw e;
          });
          png = await canvasToPng(canvas);
        } finally {
          release(canvas);
          page.cleanup();
        }

        throwIfAborted(signal);
        progress({ stage: "recognize", page: n, pages: count });
        // 그린 해상도를 알려 줘야 Tesseract가 글자 크기를 바르게 어림한다
        await abortable(tess.setParameters({ user_defined_dpi: String(Math.round(scale * 72)) }), signal);
        const { data } = await abortable(tess.recognize(png, {}, { text: true, blocks: true }), signal);
        pages.push(toPage(n, data));
      }
      return { pages, totalPages, truncated: totalPages > count };
    }

    // 그림 파일: 사진 방향(EXIF)을 맞추고, 너무 크면 줄여서 한 쪽으로 읽는다
    progress({ stage: "load", page: 0, pages: 1 });
    tess = await startWorker(T, langs, signal, (w) => (spawned = w));
    await abortable(tess.setParameters({ tessedit_pageseg_mode: psmFor(T, opts.layout, false) }), signal);

    throwIfAborted(signal);
    progress({ stage: "render", page: 1, pages: 1 });
    const bitmap = await abortable(createImageBitmap(file, { imageOrientation: "from-image" }), signal).catch((e: unknown) => {
      if (e instanceof DOMException && e.name === "AbortError") throw e;
      throw new Error("이 그림 파일을 열 수 없습니다");
    });
    const canvas = document.createElement("canvas");
    let png: Blob;
    try {
      const s = fitScale(bitmap.width, bitmap.height);
      canvas.width = Math.max(1, Math.round(bitmap.width * s));
      canvas.height = Math.max(1, Math.round(bitmap.height * s));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("그림을 그릴 수 없습니다");
      ctx.fillStyle = "#fff"; // 투명 PNG는 흰 바탕 위에
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      png = await canvasToPng(canvas);
    } finally {
      bitmap.close();
      release(canvas);
    }

    throwIfAborted(signal);
    progress({ stage: "recognize", page: 1, pages: 1 });
    const { data } = await abortable(tess.recognize(png, {}, { text: true, blocks: true }), signal);
    return { pages: [toPage(1, data)], totalPages: 1, truncated: false };
  } finally {
    // 일꾼·pdf.js를 늘 정리한다. 정리 중 오류는 원래 결과·오류를 덮지 않게 삼킨다.
    // (spawned는 콜백에서 채워져 TS가 null로만 본다 — 형을 다시 알려 준다)
    if (tess) await tess.terminate().catch(() => {});
    else (spawned as Worker | null)?.terminate();
    if (pdfTask) await pdfTask.destroy().catch(() => {});
  }
}
