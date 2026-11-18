// 브라우저 글자 인식(OCR) 공용 약속 (ADR-032). 엔진(recognize.ts)과 확인 대기 화면이 이 타입으로 주고받는다.
// 인식은 실무자 브라우저 안에서만 한다 — 파일·글자를 외부 서비스로 보내지 않는다.

// 처음 지원 언어 (Tesseract 언어 코드). 필요하면 늘린다.
export type OcrLang = "kor" | "eng" | "fra";

export type OcrWord = { text: string; confidence: number }; // confidence 0~100
export type OcrLine = { text: string; words: OcrWord[] };
export type OcrPage = {
  page: number; // 1부터. 그림 파일은 1
  text: string; // lines를 줄바꿈으로 이은 것 (인식된 그대로, 고치지 않음)
  lines: OcrLine[];
  confidence: number; // 쪽 평균 0~100
};
export type OcrResult = {
  pages: OcrPage[];
  totalPages: number; // 파일 전체 쪽 수
  truncated: boolean; // maxPages를 넘어 일부만 읽었는지
};

export type OcrProgress = {
  stage: "load" | "render" | "recognize";
  page: number; // 지금 처리 중인 쪽 (load 단계는 0)
  pages: number; // 읽을 쪽 수
};

// 글자 배치 — Tesseract 쪽 나누기 방식(PSM). auto: PDF는 문서(줄 단위), 그림은 한 덩어리.
// 가상 표본 측정: 스캔 PDF는 문서 방식이 오류를 크게 줄이고(한국어 12.9% → 5.3%), 기울어진 사진은 한 덩어리가 낫다 (ADR-032 보완)
export type OcrLayout = "auto" | "document" | "block";

export type RecognizeOptions = {
  langs: OcrLang[];
  layout?: OcrLayout; // 기본 auto
  signal?: AbortSignal; // 취소
  onProgress?: (p: OcrProgress) => void;
  maxPages?: number; // 기본 30
};

// 이보다 낮은 낱말은 미리보기에서 "확인 필요"로 표시한다 (저장 글은 그대로)
export const LOW_CONFIDENCE = 60;
