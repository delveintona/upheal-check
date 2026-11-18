// 브라우저 글자 인식(OCR) 파일을 node_modules에서 public/ocr/로 복사한다 (ADR-032).
// 실행 중에 CDN에서 받지 않도록 앱이 직접 내준다. 복사본은 저장소에 넣지 않는다(.gitignore).
// npm run dev / npm run build 앞에서 저절로 돈다(predev·prebuild). 손으로: node scripts/copy-ocr-assets.mjs
import { createRequire } from "node:module";
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(root, "package.json"));
const pkgDir = (name) => dirname(require.resolve(`${name}/package.json`));
const out = join(root, "public", "ocr");

let copied = 0;
let kept = 0;

// 크기와 시각이 같으면 건너뛴다 (dev를 켤 때마다 20MB를 다시 쓰지 않게)
function copy(src, dest) {
  const s = statSync(src);
  if (existsSync(dest)) {
    const d = statSync(dest);
    if (d.size === s.size && d.mtimeMs >= s.mtimeMs) {
      kept++;
      return;
    }
  }
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(src, dest);
  copied++;
}

function copyDir(src, dest, keep = () => true) {
  for (const name of readdirSync(src)) {
    const from = join(src, name);
    if (statSync(from).isDirectory()) copyDir(from, join(dest, name), keep);
    else if (keep(name)) copy(from, join(dest, name));
  }
}

// 1) Tesseract 일꾼(worker)과 엔진(core). LSTM 전용 엔진만 쓴다 — 기기에 맞춰 셋 중 하나를 고른다.
const tjs = pkgDir("tesseract.js");
const core = pkgDir("tesseract.js-core");
copy(join(tjs, "dist", "worker.min.js"), join(out, "tesseract", "worker.min.js"));
copy(join(tjs, "LICENSE.md"), join(out, "tesseract", "LICENSE.md"));
for (const f of ["tesseract-core-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js", "tesseract-core-relaxedsimd-lstm.wasm.js"]) {
  copy(join(core, f), join(out, "tesseract", "core", f));
}
copy(join(core, "LICENSE"), join(out, "tesseract", "core", "LICENSE"));

// 2) 언어 자료 (LSTM용 best_int, gzip 그대로). 언어를 늘리면 여기와 types.ts의 OcrLang에 함께 추가.
for (const lang of ["kor", "eng", "fra"]) {
  copy(join(pkgDir(`@tesseract.js-data/${lang}`), "4.0.0_best_int", `${lang}.traineddata.gz`), join(out, "lang", `${lang}.traineddata.gz`));
}

// 3) pdf.js 일꾼과 보조 파일 (스캔 그림 풀기 wasm, 글꼴·CMap·색 프로필). 옛 브라우저까지 되는 legacy 빌드.
const pdf = pkgDir("pdfjs-dist");
copy(join(pdf, "legacy", "build", "pdf.worker.min.mjs"), join(out, "pdfjs", "pdf.worker.min.mjs"));
copy(join(pdf, "LICENSE"), join(out, "pdfjs", "LICENSE"));
// quickjs(PDF 안 스크립트 실행)는 쓰지 않는다
copyDir(join(pdf, "wasm"), join(out, "pdfjs", "wasm"), (name) => !name.startsWith("quickjs"));
copyDir(join(pdf, "cmaps"), join(out, "pdfjs", "cmaps"));
copyDir(join(pdf, "standard_fonts"), join(out, "pdfjs", "standard_fonts"));
copyDir(join(pdf, "iccs"), join(out, "pdfjs", "iccs"));

console.log(`[ocr] public/ocr 준비: 새로 복사 ${copied}개, 그대로 ${kept}개`);
