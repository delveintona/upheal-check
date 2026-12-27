"use client";

import { RawView } from "@/components/raw-view";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";
import type { ImportDraft, ImportResult } from "@/app/api/import/route";
import { ConfirmBox } from "@/components/confirm-box";
import { classify, type Classification } from "@/lib/classify";
import { DOC_KIND_LABELS, docKindOfName } from "@/lib/doc-kinds";
import type { DriveFile } from "@/lib/intake-import";
import { REASON_LABEL, SOURCE_LABEL } from "@/lib/labels";
import { LOW_CONFIDENCE, type OcrLang, type OcrLayout, type OcrLine, type OcrProgress, type OcrResult } from "@/lib/ocr/types";
import { REASONS, SOURCES, type Reason, type Source } from "@/lib/types";

const field = "h-8 w-full rounded-lg border border-line-strong bg-white px-2 text-[13px] text-ink focus:border-ink focus:outline-none";
const primary = "h-9 rounded-lg bg-ink px-4 text-sm font-medium text-white hover:bg-accent-dark disabled:opacity-60";
const secondary = "h-8 rounded-lg border border-line-strong bg-white px-3 text-[13px] text-ink hover:bg-canvas disabled:opacity-60";
// 위쪽 "N건 저장" 옆 "취소" — 주 버튼과 같은 높이 (ADR-036)
const secondaryLg = "h-9 rounded-lg border border-line-strong bg-white px-4 text-sm font-medium text-ink hover:bg-canvas disabled:opacity-60";
// 건마다 머리줄 오른쪽 "저장"·"취소" (ADR-036)
const primarySm = "h-8 rounded-lg bg-ink px-3 text-[13px] font-medium text-white hover:bg-accent-dark disabled:opacity-60";

// 원문이 빈 건은 저장하지 않고 목록에 남긴다 — 체크는 언제든 되지만 저장할 때 막는다 (ADR-036)
const EMPTY_TEXT = "원문이 비어 있어 저장하지 않았습니다 — Run OCR로 읽고 원문에 붙인 뒤 저장하세요";

// 드라이브 사건이 7일 이상 기다리면 빨간 "오래 기다림" (ADR-036, QA 1)
const LONG_WAIT = 7;

// 한국 날짜(YYYY-MM-DD). 드라이브 시각은 UTC라 앞 10글자를 그대로 쓰면 하루 어긋날 수 있다 (ADR-036)
const seoulDay = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date(iso));

// "11월 10일 14:05" — 서버·브라우저가 같은 글을 내도록 조각으로 직접 잇는다 (ADR-036)
function seoulTime(iso: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("month")}월 ${get("day")}일 ${get("hour")}:${get("minute")}`;
}

// 날짜(YYYY-MM-DD) 두 개 사이의 날 수
const daysBetween = (from: string, to: string) => Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000));

type DriveItem = DriveFile & { imported: boolean };

// 글자 인식(OCR) 엔진 — 무거워서 필요할 때만 불러온다 (ADR-032). 인식은 이 브라우저 안에서만 한다.
type OcrEngine = typeof import("@/lib/ocr/recognize");
let enginePromise: Promise<OcrEngine> | null = null;
function loadEngine() {
  enginePromise ??= import("@/lib/ocr/recognize").catch((e) => {
    enginePromise = null; // 다음에 다시 시도
    throw e;
  });
  return enginePromise;
}

// 읽지 못한 파일이 생겼을 때만 엔진을 불러온다
function useOcrEngine(needed: boolean) {
  const [engine, setEngine] = useState<OcrEngine | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!needed || engine) return;
    let alive = true;
    loadEngine()
      .then((m) => alive && setEngine(m))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [needed, engine]);
  return { engine, failed };
}

const UPLOAD_MAX = 4 * 1024 * 1024; // 서버(Edge Function)로 올릴 수 있는 파일 크기
const isPdf = (f: File) => /\.pdf$/i.test(f.name) || f.type === "application/pdf";
const NO_SUGGESTION: Classification = { country: null, reason: null, documents: [], language: null };

// 올린 스캔본·사진: 글이 없는 빈 건을 만들고 파일은 이 브라우저에만 둔다 → 카드에서 글자 인식
function ocrDraft(f: File): ImportDraft {
  return {
    source: f.name,
    caseNo: null,
    raw_text: "",
    suggestion: NO_SUGGESTION,
    attachments: [{ source: "upload", name: f.name }],
    unreadable: [f.name],
  };
}

const OCR_LANGS: { value: OcrLang; label: string }[] = [
  { value: "kor", label: "한국어" },
  { value: "eng", label: "영어" },
  { value: "fra", label: "프랑스어" },
];

// 원문에 붙일 글 — 머리줄 + (여러 쪽이면) 쪽 표시 + 인식된 글 그대로. 고치거나 다듬지 않는다.
function ocrBlock(name: string, r: OcrResult) {
  const first = r.pages[0]?.page ?? 1;
  const last = r.pages[r.pages.length - 1]?.page ?? first;
  const range = first === last ? `${first}쪽` : `${first}~${last}쪽`;
  const total = r.truncated ? ` (전체 ${r.totalPages}쪽 중)` : "";
  const head = `[글자 인식 결과 · ${name} · ${range}${total} · 원본과 대조 필요]`;
  const body = r.pages.length > 1 ? r.pages.map((p) => `[${p.page}쪽]\n${p.text}`).join("\n\n") : (r.pages[0]?.text ?? "");
  return `${head}\n${body}`;
}

// 드라이브 사건 폴더 하나 = 인테이크 한 건 (ADR-025). 사건 폴더 구조가 없으면 파일 하나가 한 건.
// since = 사건의 가장 이른 파일 날짜(한국 날짜) — 사건이 들어와 기다리기 시작한 날. 나중에 파일이 더해져도 대기 일수가 줄지 않게 (ADR-036)
type DriveCase = { key: string; caseNo: string | null; files: DriveItem[]; imported: boolean; since: string };

function toCases(files: DriveItem[]): DriveCase[] {
  const map = new Map<string, DriveCase>();
  for (const f of files) {
    const key = f.caseNo ?? `file:${f.id}`;
    const c = map.get(key) ?? { key, caseNo: f.caseNo, files: [], imported: false, since: "" };
    c.files.push(f);
    c.imported ||= f.imported; // 사건의 파일 하나라도 가져왔으면 그 사건은 가져온 것
    const day = f.modifiedTime ? seoulDay(f.modifiedTime) : "";
    if (day && (!c.since || day < c.since)) c.since = day;
    map.set(key, c);
  }
  // 오래 기다린 사건부터 (ADR-036, QA 1). 날짜를 모르는 사건은 맨 뒤.
  return [...map.values()].sort(
    (a, b) => (a.since || "9999").localeCompare(b.since || "9999") || (a.caseNo ?? "").localeCompare(b.caseNo ?? ""),
  );
}

// 저장 전 실무자가 고칠 수 있는 칸. 원문(raw_text)은 고칠 칸을 두지 않는다.
type Row = ImportDraft & {
  key: string;
  include: boolean;
  case_no: string;
  received_at: string;
  source_kind: Source;
  language: string;
  country: string;
  reason: Reason | "";
  local: Record<string, File>; // 직접 올렸지만 글을 못 꺼낸 파일 (이 브라우저에만, 글자 인식용)
  ocrDone: string[]; // 글자 인식 결과를 원문에 붙인 파일 이름
  ocrStarted: string[]; // 글자 인식을 시작한 파일 이름 — 취소로 뺄 때 한 번 더 묻는 기준 (ADR-036)
  blocked: boolean; // 원문이 비어 저장을 막은 건 — 카드에 이유를 보인다 (ADR-036)
};

const hasOcrWork = (r: Row) => r.ocrStarted.length > 0 || r.ocrDone.length > 0;

// 카드 열쇠 — 숫자 세기는 개발 중 화면 즉시 반영(파일 다시 읽기) 때 0으로 돌아가 겹쳤다. 시각+무작위로 겹치지 않게
const newKey = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

// 접수번호 기본값: 드라이브 사건 폴더 이름, 없으면 파일 이름. 같은 번호가 이미 있으면 -2, -3을 붙인다(접수번호는 겹칠 수 없음).
function toRow(d: ImportDraft, today: string, taken: Set<string>, local: Record<string, File> = {}): Row {
  const base = d.caseNo || d.source.replace(/\.[^.\s]+(?=( \d+행)?$)/, "");
  let case_no = base;
  for (let n = 2; taken.has(case_no); n++) case_no = `${base}-${n}`;
  taken.add(case_no);
  return {
    ...d,
    key: newKey(),
    // 읽힌 글이 없으면 처음엔 고르지 않는다. 체크는 막지 않고, 저장할 때 원문이 빈 건을 거른다 (ADR-036)
    include: d.raw_text.trim() !== "",
    case_no,
    received_at: today,
    source_kind: d.attachments.some((a) => a.source === "drive") ? "form" : "other",
    language: d.suggestion.language?.value ?? "",
    country: d.suggestion.country?.value ?? "",
    reason: d.suggestion.reason?.value ?? "",
    local,
    ocrDone: [],
    ocrStarted: [],
    blocked: false,
  };
}

export function ImportPanel({
  accept,
  drive,
  today,
  checkedAt,
  countries,
}: {
  accept: string;
  drive: { files: DriveItem[] } | { error: string } | null;
  today: string;
  checkedAt: string; // 드라이브 목록을 확인한 시각(ISO) — "마지막 확인" (ADR-036)
  countries: string[]; // 분류 제안용 — 이미 쓰는 국가 이름
}) {
  const router = useRouter();
  const files = drive && "files" in drive ? drive.files : [];
  const [importedNow, setImportedNow] = useState<string[]>([]); // 이 화면에서 방금 저장한 사건
  const cases = toCases(files).map((c) => ({ ...c, imported: c.imported || importedNow.includes(c.key) }));
  const fresh = cases.filter((c) => !c.imported);
  const old = cases.filter((c) => c.imported);
  const longCount = fresh.filter((c) => c.since && daysBetween(c.since, today) >= LONG_WAIT).length;

  // 처음엔 아무것도 고르지 않는다 — 드라이브 자료는 실제 인테이크일 수 있어 실무자가 하나씩 골라 읽는다 (ADR-030)
  const [picked, setPicked] = useState<string[]>([]);
  const [showOld, setShowOld] = useState(false);
  // 문서 OCR 칸 — 드라이브가 연결되지 않았으면 이 칸이 유일한 길이라 처음부터 연다 (ADR-036)
  const [uploadOpen, setUploadOpen] = useState(drive === null || "error" in drive);
  const [rows, setRows] = useState<Row[]>([]);
  const [errors, setErrors] = useState<ImportResult["errors"]>([]);
  const [busy, setBusy] = useState(false);
  // warn: 저장은 했지만 원문이 빈 건을 남겼을 때 덧붙이는 말
  const [message, setMessage] = useState<{ ok: boolean; text: string; warn?: string } | null>(null);
  const [created, setCreated] = useState<{ id: string; case_no: string }[]>([]);
  const [confirmAll, setConfirmAll] = useState(false); // 위쪽 "취소"의 확인 상자
  const listHeading = useRef<HTMLHeadingElement>(null);
  const cancelAllButton = useRef<HTMLButtonElement>(null);

  const mimeOf = new Map(files.map((f) => [f.id, f.mimeType]));
  const ocr = useOcrEngine(rows.some((r) => r.unreadable.some((n) => !r.ocrDone.includes(n))));

  async function post(init: RequestInit) {
    const res = await fetch("/api/import", { method: "POST", ...init });
    const data = (await res.json()) as ImportResult & { error?: string };
    if (!res.ok) throw new Error(data.error ?? "읽지 못했습니다");
    return data;
  }

  function addDrafts(drafts: { d: ImportDraft; local?: Record<string, File> }[]) {
    setRows((prev) => {
      const taken = new Set(prev.map((r) => r.case_no));
      return [...prev, ...drafts.map(({ d, local }) => toRow(d, today, taken, local))];
    });
  }

  async function read(init: RequestInit) {
    setBusy(true);
    setMessage(null);
    try {
      const data = await post(init);
      addDrafts(data.drafts.map((d) => ({ d })));
      setErrors((prev) => [...prev, ...data.errors]);
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  function readPicked() {
    const chosen = cases.filter((c) => picked.includes(c.key));
    const grouped = chosen.filter((c) => c.caseNo);
    const looseFiles = chosen.filter((c) => !c.caseNo).flatMap((c) => c.files);
    const loose = looseFiles.map((f) => f.id);
    // names: 글을 못 꺼낸 파일도 빈 건으로 받아 글자 인식할 수 있게 (ADR-032)
    const names = Object.fromEntries(looseFiles.map((f) => [f.id, f.name]));
    const body = grouped.length
      ? { cases: grouped.map((c) => ({ caseNo: c.caseNo, files: c.files.map((f) => ({ id: f.id, name: f.name })) })), driveIds: loose, names }
      : { driveIds: loose, names };
    read({ headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(() => setPicked([]));
  }

  // 직접 올리기: 글이 든 파일은 서버(Edge Function)가 읽고, 스캔본·사진은 이 브라우저에서 글자 인식한다 (ADR-032)
  // 사진과 4MB 넘는 파일은 서버로 보내지 않는다. 서버가 글을 못 꺼낸 PDF는 빈 건으로 만들어 카드에서 글자 인식.
  async function readUploads(picked: File[]) {
    const all = picked.filter((f) => f.size > 0);
    if (all.length === 0) {
      setMessage({ ok: false, text: "읽을 파일을 먼저 고르세요." });
      return false;
    }
    setBusy(true);
    setMessage(null);
    try {
      // 엔진은 글자 인식할 파일이 있을 때만 불러온다. 못 불러와도 올리기는 된다.
      const engineFor = (fs: File[]) => (fs.length ? loadEngine().catch(() => null) : Promise.resolve(null));
      const notText = all.filter((f) => f.type.startsWith("image/") || f.size > UPLOAD_MAX);
      let engine = await engineFor(notText);
      const localOnly = notText.filter((f) => engine?.isOcrCandidate(f.name, f.type));
      const toServer = all.filter((f) => !localOnly.includes(f));

      const drafts: { d: ImportDraft; local?: Record<string, File> }[] = [];
      const errs: ImportResult["errors"] = [];
      if (toServer.length) {
        const body = new FormData();
        for (const f of toServer) body.append("files", f, f.name);
        const data = await post({ body });
        drafts.push(...data.drafts.map((d) => ({ d })));
        const failed = data.errors.map((e) => ({ e, f: toServer.find((x) => x.name === e.source) }));
        engine ??= await engineFor(failed.flatMap(({ f }) => (f && isPdf(f) ? [f] : [])));
        for (const { e, f } of failed) {
          if (f && engine?.isOcrCandidate(f.name, f.type)) drafts.push({ d: ocrDraft(f), local: { [f.name]: f } });
          else errs.push(e);
        }
      }
      for (const f of localOnly) drafts.push({ d: ocrDraft(f), local: { [f.name]: f } });
      addDrafts(drafts);
      setErrors((prev) => [...prev, ...errs]);
      return true;
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  }

  // 글자 인식 결과를 원문 끝에 붙인다 — 이미 있는 글은 그대로 두고 뒤에 잇기만 한다. 저장 전이라 데이터베이스는 그대로.
  // 분류 제안은 붙인 뒤 전체 글로 다시 만들고, 실무자가 비워 둔 칸만 채운다.
  function attachOcr(key: string, name: string, block: string) {
    setRows((prev) =>
      prev.map((r) => {
        if (r.key !== key || r.ocrDone.includes(name)) return r;
        const wasEmpty = r.raw_text.trim() === "";
        const raw_text = r.raw_text ? `${r.raw_text}\n\n${block}` : block;
        const suggestion = classify(raw_text, countries);
        return {
          ...r,
          raw_text,
          suggestion,
          ocrDone: [...r.ocrDone, name],
          include: wasEmpty ? true : r.include, // 글이 없던 건은 이제 저장할 수 있다
          ocrStarted: r.ocrStarted.includes(name) ? r.ocrStarted : [...r.ocrStarted, name],
          language: r.language || (suggestion.language?.value ?? ""),
          country: r.country || (suggestion.country?.value ?? ""),
          reason: r.reason || (suggestion.reason?.value ?? ""),
        };
      }),
    );
  }

  function update(key: string, patch: Partial<Row>) {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  // 글자 인식을 시작한 파일 — 취소로 뺄 때 한 번 더 묻는다 (ADR-036)
  function markOcr(key: string, name: string) {
    setRows((prev) => prev.map((r) => (r.key === key && !r.ocrStarted.includes(name) ? { ...r, ocrStarted: [...r.ocrStarted, name] } : r)));
  }

  // 취소: 저장하지 않은 건을 업로드된 파일 목록에서만 뺀다. 데이터베이스·드라이브는 그대로 (ADR-036)
  function remove(keys: string[]) {
    if (keys.length === 0) return;
    setConfirmAll(false);
    setRows((prev) => prev.filter((r) => !keys.includes(r.key)));
    setMessage({ ok: true, text: `${keys.length}건을 업로드된 파일에서 뺐습니다. 저장하지 않았습니다.` });
    // 누른 버튼이 사라지므로 화면 읽기 프로그램이 길을 잃지 않게 목록 제목으로 옮긴다 (목록이 비면 그대로)
    requestAnimationFrame(() => listHeading.current?.focus());
  }

  // 위쪽 "취소": 고른 건을 뺀다. 여러 건이거나 글자 인식한 건이 있으면 화면 안에서 한 번 더 묻는다 (ADR-029·036)
  function cancelChecked() {
    const targets = rows.filter((r) => r.include);
    if (targets.length > 1 || targets.some(hasOcrWork)) setConfirmAll(true);
    else remove(targets.map((r) => r.key));
  }

  // 저장: 위쪽 "N건 저장"은 고른 건, 카드의 "저장"은 그 건 하나. 원문이 빈 건은 저장하지 않고 목록에 남긴다 (ADR-036)
  async function save(targets: Row[]) {
    const blank = targets.filter((r) => r.raw_text.trim() === "");
    const chosen = targets.filter((r) => r.raw_text.trim() !== "");
    const warn = blank.length === 0 ? undefined : targets.length > 1 ? `${blank.length}건은 ${EMPTY_TEXT}` : EMPTY_TEXT;
    setConfirmAll(false);
    if (blank.length) {
      const keys = new Set(blank.map((r) => r.key));
      setRows((prev) => prev.map((r) => (keys.has(r.key) ? { ...r, blocked: true } : r)));
    }
    if (chosen.length === 0) {
      setMessage({ ok: false, text: warn ?? "저장할 건을 먼저 고르세요." });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/intakes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          intakes: chosen.map((r) => ({
            case_no: r.case_no,
            received_at: r.received_at || null,
            source: r.source_kind,
            language: r.language,
            raw_text: r.raw_text,
            form_row: r.form_row,
            country: r.country,
            reason: r.reason || null,
            raw_attachments: r.attachments,
          })),
        }),
      });
      const data = (await res.json()) as {
        created?: { id: string; case_no: string }[];
        error?: string;
        errors?: { index: number; field: string; message: string }[];
      };
      if (!res.ok) {
        const detail = data.errors?.map((e) => `${chosen[e.index]?.source}: ${e.field} ${e.message}`).join(" / ");
        throw new Error(detail || data.error || "저장하지 못했습니다");
      }
      setCreated((prev) => [...(data.created ?? []), ...prev]);
      const savedKeys = chosen.flatMap((r) => (r.caseNo ? [r.caseNo] : r.attachments.map((a) => (a.drive_id ? `file:${a.drive_id}` : ""))));
      setImportedNow((prev) => [...new Set([...prev, ...savedKeys])]);
      // 열쇠로 뺀다 — 저장하는 동안 칸을 고쳐 줄 객체가 바뀌어도 저장한 건이 남지 않게
      const done = new Set(chosen.map((r) => r.key));
      setRows((prev) => prev.filter((r) => !done.has(r.key)));
      setMessage({ ok: true, text: `${data.created?.length ?? 0}건을 접수 사건으로 저장했습니다.`, warn });
      router.refresh(); // 사이드바 숫자·위쪽 확인 대기 수를 새로
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message, warn });
    } finally {
      setBusy(false);
    }
  }

  const checked = rows.filter((r) => r.include);
  const toggle = (key: string, on: boolean) => setPicked((p) => (on ? [...p, key] : p.filter((x) => x !== key)));
  const confirmText = (targets: Row[]) =>
    `${targets.length > 1 ? `고른 ${targets.length}건을` : "이 건을"} 업로드된 파일에서 뺍니다. ${
      targets.some(hasOcrWork) ? "글자 인식으로 읽은 내용도 함께 사라집니다." : "저장하지 않은 내용은 사라집니다."
    }`;

  return (
    <div className="mt-5 space-y-5">
      <section className="rounded-xl border border-line">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="font-semibold">
              구글 드라이브 새 사건 <span className="tabular-nums text-muted">{fresh.length}</span>
            </h2>
            {longCount > 0 && (
              <span className="text-[13px] font-medium text-red-700">
                {LONG_WAIT}일 이상 기다린 사건 {longCount}건
              </span>
            )}
            {drive && "files" in drive && <span className="text-xs text-muted">마지막 확인: {seoulTime(checkedAt)}</span>}
          </div>
          {cases.length > 0 && (
            <button type="button" disabled={busy || picked.length === 0} className={primary} onClick={readPicked}>
              {busy ? "읽는 중…" : `선택한 ${picked.length}건 읽기`}
            </button>
          )}
        </header>
        <div className="p-4">
          {drive === null ? (
            <p className="text-muted">
              아직 연결되지 않았습니다. 관리자가 Supabase Secrets에 구글 서비스 계정·폴더 ID를 넣으면 연결한 폴더의 파일이 여기에 보입니다.
            </p>
          ) : "error" in drive ? (
            <p className="text-red-700">드라이브를 불러오지 못했습니다: {drive.error}</p>
          ) : (
            <>
              {fresh.length === 0 ? (
                <p className="text-muted">새로 들어온 사건이 없습니다. 위쪽 새로고침을 누르면 다시 확인합니다.</p>
              ) : (
                <>
                  <p className="mb-3 rounded-lg border border-[#F2C9B5] bg-[#FDF3EE] px-3 py-2 text-[13px] text-ink">
                    드라이브 자료는 실제 인테이크일 수 있습니다. 어필과 실제 자료를 다루기로 합의하기 전에는 가상 자료만 골라 읽고
                    저장하세요.
                  </p>
                  <CaseList cases={fresh} picked={picked} onToggle={toggle} today={today} />
                </>
              )}
              {old.length > 0 && (
                <div className="mt-3">
                  <button type="button" onClick={() => setShowOld((v) => !v)} className="text-[13px] text-muted hover:text-ink" aria-expanded={showOld}>
                    이미 가져온 사건 {old.length}건 {showOld ? "접기" : "보기"}
                  </button>
                  {showOld && (
                    <div className="mt-2">
                      <CaseList cases={old} picked={picked} onToggle={toggle} today={today} done />
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* 문서 OCR — <details> 제목줄은 누르는 버튼인지 알기 어려웠다(QA 8). 진짜 버튼 + 펼침 화살표로 연다 (ADR-036) */}
      <section className="rounded-xl border border-line">
        <h2>
          <button
            type="button"
            id="upload-toggle"
            aria-expanded={uploadOpen}
            aria-controls="upload-region"
            aria-label="문서 OCR"
            aria-describedby="upload-toggle-hint"
            onClick={() => setUploadOpen((v) => !v)}
            className={`group flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink ${
              uploadOpen ? "rounded-t-xl" : "rounded-xl"
            }`}
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-line bg-canvas text-ink-soft group-hover:bg-white" aria-hidden>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 16V4M7 9l5-5 5 5" />
                <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
              </svg>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">문서 OCR</span>
              <span id="upload-toggle-hint" className="block text-xs font-normal text-muted">
                PDF·Word·한글·사진 파일을 올려 읽습니다
              </span>
            </span>
            <span
              className="grid size-8 shrink-0 place-items-center rounded-lg border border-line-strong bg-white text-ink group-hover:border-ink"
              aria-hidden
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={`transition-transform motion-reduce:transition-none ${uploadOpen ? "rotate-180" : ""}`}
              >
                <path d="M6 9l6 6 6-6" />
              </svg>
            </span>
          </button>
        </h2>
        {/* 접어도 고른 파일 목록이 남도록 숨기기만 한다 */}
        <div id="upload-region" role="region" aria-labelledby="upload-toggle" hidden={!uploadOpen}>
          <UploadBox accept={accept} busy={busy} onRead={readUploads} />
        </div>
      </section>

      {/* 알림 칸은 늘 두고 내용만 바꾼다 — 화면 읽기 프로그램이 바뀐 말을 읽게 */}
      <div role="status" className={message ? "space-y-1" : "sr-only"}>
        {message && <p className={message.ok ? "text-green-700" : "text-red-700"}>{message.text}</p>}
        {message?.warn && <p className="text-red-700">{message.warn}</p>}
      </div>

      {created.length > 0 && (
        <section className="rounded-xl border border-line p-4">
          <h2 className="mb-2 font-semibold">저장한 사건</h2>
          <ul className="flex flex-wrap gap-2">
            {created.map((c) => (
              <li key={c.id}>
                <Link href={`/intakes/${c.id}`} className="block rounded-lg border border-line-strong px-2.5 py-1 text-[13px] hover:bg-canvas">
                  {c.case_no}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {errors.length > 0 && (
        <details className="rounded-xl border border-red-200 bg-red-50 p-4">
          <summary className="cursor-pointer font-semibold text-red-800">글을 꺼내지 못한 파일 {errors.length}개</summary>
          <ul className="mt-2 list-disc pl-5 text-red-800">
            {errors.map((e, i) => (
              <li key={i}>
                {e.source}: {e.error}
              </li>
            ))}
          </ul>
        </details>
      )}

      {rows.length > 0 && (
        <section className="space-y-3" aria-labelledby="drafts-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="drafts-heading" ref={listHeading} tabIndex={-1} className="font-semibold outline-none">
              업로드된 파일 <span className="tabular-nums text-muted">{rows.length}</span>
            </h2>
            {/* 위쪽 저장·취소는 체크한 건 모두에 (ADR-036) */}
            <div className="flex items-center gap-2">
              <button type="button" disabled={busy || checked.length === 0} onClick={() => save(checked)} className={primary}>
                {checked.length}건 저장
              </button>
              <button ref={cancelAllButton} type="button" disabled={busy || checked.length === 0} onClick={cancelChecked} className={secondaryLg}>
                취소
              </button>
            </div>
          </div>
          {confirmAll && checked.length > 0 && (
            <ConfirmBox
              message={confirmText(checked)}
              confirmLabel="목록에서 빼기"
              cancelLabel="그대로 두기"
              onConfirm={() => remove(checked.map((r) => r.key))}
              onCancel={() => {
                setConfirmAll(false);
                requestAnimationFrame(() => cancelAllButton.current?.focus());
              }}
            />
          )}
          {rows.map((r) => (
            <DraftCard
              key={r.key}
              row={r}
              busy={busy}
              onChange={(patch) => update(r.key, patch)}
              ocr={ocr}
              mimeOf={mimeOf}
              onAttach={(name, block) => attachOcr(r.key, name, block)}
              onOcrStart={(name) => markOcr(r.key, name)}
              onSave={() => save([r])}
              onRemove={() => remove([r.key])}
              confirmText={confirmText([r])}
            />
          ))}
        </section>
      )}
    </div>
  );
}

// 드라이브 사건 목록 — 표처럼 칸 너비를 비율로 나눠, 가운데 패널을 숨겨 넓어져도 모든 칸이 함께 늘어난다 (ADR-036).
// 기준은 화면이 아니라 이 목록의 너비(container query). 36rem보다 좁으면 한 줄로 흘려 쓴다.
const CASE_GRID = "@xl:grid @xl:grid-cols-[auto_minmax(0,3fr)_minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1fr)] @xl:gap-x-4";

function CaseList({
  cases,
  picked,
  onToggle,
  today,
  done,
}: {
  cases: DriveCase[];
  picked: string[];
  onToggle: (key: string, on: boolean) => void;
  today: string;
  done?: boolean;
}) {
  return (
    <div className="@container max-h-80 overflow-auto rounded-lg border border-line">
      <div aria-hidden className={`sticky top-0 z-10 hidden border-b border-line bg-canvas px-3 py-1.5 text-xs text-muted ${CASE_GRID}`}>
        <span className="size-4" />
        <span>사건</span>
        <span>파일</span>
        <span>대기</span>
        <span>들어온 날</span>
      </div>
      <ul className="divide-y divide-line-soft">
        {cases.map((c) => {
          // 대기 일수: 사건이 들어온 날(한국 날짜)부터 오늘까지 (ADR-036, QA 1)
          const wait = c.since ? daysBetween(c.since, today) : null;
          const long = !done && wait !== null && wait >= LONG_WAIT;
          const name = c.caseNo ?? c.files[0].name;
          return (
            <li key={c.key}>
              <details className="group">
                <summary className={`flex cursor-pointer list-none flex-wrap items-center gap-x-2.5 gap-y-1 px-3 py-2 hover:bg-canvas/60 ${CASE_GRID}`}>
                  <input
                    type="checkbox"
                    className="size-4 accent-ink"
                    checked={picked.includes(c.key)}
                    onChange={(e) => onToggle(c.key, e.target.checked)}
                    onClick={(e) => e.stopPropagation()}
                    aria-label={`${name} 고르기`}
                  />
                  <span className="min-w-0 flex-1 basis-40 truncate font-medium">{name}</span>
                  <span className="shrink-0 text-xs text-muted">{c.caseNo ? `파일 ${c.files.length}개 ▾` : ""}</span>
                  <span className="flex shrink-0 flex-wrap items-center gap-1.5 text-xs">
                    {done ? (
                      <span className="rounded-md bg-[#EEF0F4] px-1.5 py-px text-ink-soft">가져옴</span>
                    ) : wait === null ? (
                      <span className="text-muted">날짜 모름</span>
                    ) : wait === 0 ? (
                      <span className="rounded-md bg-brand-soft px-1.5 py-px font-medium text-brand-ink">오늘 들어옴</span>
                    ) : (
                      <>
                        <span className={`tabular-nums ${long ? "font-medium text-red-700" : "text-muted"}`}>{wait}일 대기</span>
                        {long && (
                          <span className="rounded-md bg-red-50 px-1.5 py-px font-medium text-red-700 ring-1 ring-inset ring-red-200">
                            오래 기다림
                          </span>
                        )}
                      </>
                    )}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-muted">
                    <span className="sr-only">들어온 날 </span>
                    {c.since || "—"}
                  </span>
                </summary>
                {c.caseNo && (
                  <ul className="space-y-0.5 border-t border-line-soft bg-canvas/50 px-9 py-2 text-[13px] text-ink-soft">
                    {c.files.map((f) => (
                      <li key={f.id} className="truncate">
                        {f.name}
                        <span className="ml-2 text-xs text-muted">
                          {docKindOfName(f.name) ? DOC_KIND_LABELS[docKindOfName(f.name)!] : "서식 이름 확인 필요"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function DraftCard({
  row,
  busy,
  onChange,
  ocr,
  mimeOf,
  onAttach,
  onOcrStart,
  onSave,
  onRemove,
  confirmText,
}: {
  row: Row;
  busy: boolean;
  onChange: (patch: Partial<Row>) => void;
  ocr: { engine: OcrEngine | null; failed: boolean };
  mimeOf: Map<string, string>;
  onAttach: (name: string, block: string) => void;
  onOcrStart: (name: string) => void;
  onSave: () => void;
  onRemove: () => void;
  confirmText: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const s = row.suggestion;
  const empty = row.raw_text.trim() === "";
  const [bigText, setBigText] = useState(false); // 원문 칸 글자·높이 키우기
  // 글자 인식할 수 있는 파일: 이 브라우저에 있는 올린 파일, 또는 드라이브 파일(브라우저로 받아 옴)
  const engine = ocr.engine;
  const ocrFiles = engine
    ? row.unreadable.flatMap((name) => {
        if (row.ocrDone.includes(name)) return [];
        const file = row.local[name];
        const driveId = row.attachments.find((a) => a.name === name && a.drive_id)?.drive_id;
        if (!file && !driveId) return [];
        if (!engine.isOcrCandidate(name, file?.type || (driveId ? mimeOf.get(driveId) : undefined))) return [];
        return [{ name, file, driveId }];
      })
    : [];
  const evidence = [
    s.country && `국가 “${s.country.evidence}”`,
    s.reason && `사유 “${s.reason.evidence}”`,
    ...s.documents.map((d) => `서류 “${d.evidence}”`),
  ].filter(Boolean);

  // 카드의 취소: 글자 인식한 건만 한 번 더 묻는다 (ADR-036)
  function cancel() {
    if (hasOcrWork(row)) setConfirming(true);
    else onRemove();
  }

  return (
    <article className="@container rounded-xl border border-line">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-3">
        {/* 체크는 언제든 된다 — 원문이 빈 건은 저장할 때 걸러 이유를 보인다 (ADR-036) */}
        <label className="flex min-w-0 items-center gap-2">
          <input
            type="checkbox"
            checked={row.include}
            onChange={(e) => onChange({ include: e.target.checked })}
            className="size-4 shrink-0 accent-ink"
          />
          <span className="truncate font-medium">{row.source}</span>
        </label>
        <span className="text-xs text-muted">
          {row.attachments.length > 1 && `파일 ${row.attachments.length}개 · `}
          {[...row.raw_text].length.toLocaleString()}자
        </span>
        {/* 이 건만 저장·취소 (ADR-036) */}
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <button type="button" disabled={busy} onClick={onSave} aria-label={`${row.source} 저장`} className={primarySm}>
            저장
          </button>
          <button ref={cancelButton} type="button" disabled={busy} onClick={cancel} aria-label={`${row.source} 취소`} className={secondary}>
            취소
          </button>
        </div>
      </header>
      {confirming && (
        <div className="border-b border-line px-4 py-3">
          <ConfirmBox
            message={confirmText}
            confirmLabel="목록에서 빼기"
              cancelLabel="그대로 두기"
            onConfirm={() => {
              setConfirming(false);
              onRemove();
            }}
            onCancel={() => {
              setConfirming(false);
              requestAnimationFrame(() => cancelButton.current?.focus());
            }}
          />
        </div>
      )}
      {row.blocked && empty && <p className="border-b border-red-200 bg-red-50 px-4 py-2 text-[13px] text-red-800">{EMPTY_TEXT}</p>}
      {/* 원문 칸 : 분류 칸 = 2 : 1 — 고정 너비 없이 카드 너비를 따라 함께 늘어난다 (ADR-036) */}
      <div className="grid gap-4 p-4 @3xl:grid-cols-[minmax(0,2fr)_minmax(16rem,1fr)]">
        <div className="min-w-0">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[13px] text-muted">
              <span className="font-medium text-ink">원문</span> · 파일에서 읽은 그대로, 저장 후에도 고치지 않음
            </p>
            {!empty && (
              <button
                type="button"
                aria-pressed={bigText}
                onClick={() => setBigText((v) => !v)}
                className={`h-7 rounded-lg border px-2.5 text-xs font-medium ${bigText ? "border-ink bg-ink text-white" : "border-line-strong bg-white text-ink-soft hover:bg-canvas"}`}
              >
                크게 보기
              </button>
            )}
          </div>
          {empty ? (
            <p className="rounded-[10px] border border-dashed border-line-strong p-4 text-[13px] text-muted">
              {ocrFiles.length > 0
                ? "글을 꺼낸 파일이 없어 아직 저장할 수 없습니다. 아래 [Run OCR]로 스캔본·사진을 읽고 원문에 붙이면 저장할 수 있습니다."
                : "글을 꺼낼 수 있는 파일이 없어 저장할 수 없습니다. 배포용 hwp와 옛 doc는 읽지 못합니다."}
            </p>
          ) : (
            <div
              tabIndex={0}
              aria-label="원문"
              className={`min-h-40 overflow-auto rounded-[10px] border border-line bg-white p-5 ${bigText ? "max-h-[85vh]" : "max-h-[60vh]"}`}
            >
              <RawView text={row.raw_text} big={bigText} />
            </div>
          )}
          {row.unreadable.length > 0 && (
            <p className="mt-2 text-xs text-warn">
              글을 꺼내지 못한 파일 {row.unreadable.length}개, 첨부 기록에는 남깁니다: {row.unreadable.join(", ")}
              {row.ocrDone.length > 0 && ` · 글자 인식 결과를 붙인 파일: ${row.ocrDone.join(", ")}`}
            </p>
          )}
          {ocr.failed && row.unreadable.some((n) => !row.ocrDone.includes(n)) && (
            <p className="mt-2 text-xs text-muted">글자 인식 기능을 불러오지 못했습니다. 화면을 새로 고친 뒤 다시 시도하세요.</p>
          )}
          {engine &&
            ocrFiles.map((f) => (
              <OcrBox
                key={f.name}
                engine={engine}
                name={f.name}
                file={f.file}
                driveId={f.driveId}
                language={row.language}
                onStart={() => onOcrStart(f.name)}
                onAttach={(block) => onAttach(f.name, block)}
              />
            ))}
        </div>
        {/* 분류 칸: 카드가 중간 너비면 두 줄씩, 넓으면 오른쪽 한 줄 */}
        <div className="grid content-start gap-2 @md:grid-cols-2 @3xl:grid-cols-1">
          {evidence.length > 0 ? (
            <p className="rounded-lg bg-brand-soft p-2 text-xs text-brand-ink @md:col-span-2 @3xl:col-span-1">
              원문에서 찾은 근거: {evidence.join(", ")} — 아래 칸에 미리 채웠습니다. 확인하세요.
            </p>
          ) : (
            <p className="text-xs text-muted @md:col-span-2 @3xl:col-span-1">원문에서 찾은 분류 제안이 없습니다. 직접 입력하세요.</p>
          )}
          <Field label="접수번호">
            <input value={row.case_no} onChange={(e) => onChange({ case_no: e.target.value })} className={field} />
          </Field>
          <Field label="접수일">
            <input type="date" value={row.received_at} onChange={(e) => onChange({ received_at: e.target.value })} className={field} />
          </Field>
          <Field label="접수 경로">
            <select value={row.source_kind} onChange={(e) => onChange({ source_kind: e.target.value as Source })} className={field}>
              {SOURCES.map((v) => (
                <option key={v} value={v}>
                  {SOURCE_LABEL[v]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="언어">
            <input value={row.language} onChange={(e) => onChange({ language: e.target.value })} className={field} />
          </Field>
          <Field label="국가">
            <input value={row.country} onChange={(e) => onChange({ country: e.target.value })} placeholder="미입력" className={field} />
          </Field>
          <Field label="사유">
            <select value={row.reason} onChange={(e) => onChange({ reason: e.target.value as Reason | "" })} className={field}>
              <option value="">미입력</option>
              {REASONS.map((v) => (
                <option key={v} value={v}>
                  {REASON_LABEL[v]}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>
    </article>
  );
}

// 문서 OCR — [파일 고르기] 버튼이나 끌어다 놓기로 고르고, 고른 파일을 확인한 뒤 [파일 업로드]로 읽는다.
// 브라우저 기본 파일 칸은 스타일 초기화로 버튼 모양이 사라져 누를 수 있는지 알기 어려웠다 (ADR-032 보완). 이름·버튼 문구는 ADR-036.
function UploadBox({ accept, busy, onRead }: { accept: string; busy: boolean; onRead: (files: File[]) => Promise<boolean> }) {
  const [files, setFiles] = useState<File[]>([]);
  const [over, setOver] = useState(false);
  const [sending, setSending] = useState(false); // 이 칸에서 올리는 중일 때만 "올리는 중…"
  const inputRef = useRef<HTMLInputElement>(null);
  const add = (list: FileList | null) => {
    // FileList는 입력칸을 비우면 함께 비워지므로 지금 바로 배열로 옮겨 둔다 (파일 선택 창으로 고른 파일이 목록에 안 올라가던 오류)
    const picked = list ? [...list] : [];
    if (!picked.length) return;
    // 같은 이름·크기는 한 번만
    setFiles((prev) => [...prev, ...picked.filter((f) => !prev.some((p) => p.name === f.name && p.size === f.size))]);
  };
  const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);

  async function upload() {
    setSending(true);
    try {
      if (await onRead(files)) setFiles([]);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-3 border-t border-line p-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          add(e.dataTransfer.files);
        }}
        className={`flex flex-col items-center gap-2 rounded-lg border-2 border-dashed px-4 py-6 text-center ${
          over ? "border-ink bg-brand-soft" : "border-line-strong bg-canvas/40"
        }`}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="text-muted" aria-hidden>
          <path d="M12 16V4M7 9l5-5 5 5" />
          <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
        </svg>
        <p className="text-[13px] text-ink-soft">파일을 여기에 끌어다 놓거나</p>
        <button type="button" onClick={() => inputRef.current?.click()} disabled={busy} className={secondary}>
          파일 고르기
        </button>
        <input
          ref={inputRef}
          id="upload-files"
          type="file"
          multiple
          accept={accept}
          className="sr-only"
          tabIndex={-1}
          aria-label="올릴 파일 고르기"
          onChange={(e) => {
            add(e.target.files);
            e.target.value = ""; // 같은 파일을 다시 골라도 반응하게
          }}
        />
      </div>

      {files.length > 0 && (
        <div>
          <p className="mb-1 text-xs text-muted">고른 파일 {files.length}개</p>
          <ul className="divide-y divide-line-soft rounded-lg border border-line text-[13px]">
            {files.map((f) => (
              // 이름 : 크기 = 4 : 1 비율 — 칸이 넓어져도 크기가 오른쪽 끝에 홀로 떨어지지 않게 (ADR-036)
              <li key={`${f.name}-${f.size}`} className="grid grid-cols-[minmax(0,4fr)_minmax(0,1fr)_auto] items-center gap-3 py-1 pl-3 pr-1.5">
                <span className="truncate">{f.name}</span>
                <span className="tabular-nums text-muted">{kb(f.size)}</span>
                {/* 빼기는 X 아이콘 — 올리면 붉은 바탕으로 또렷하게 (ADR-036) */}
                <button
                  type="button"
                  onClick={() => setFiles((prev) => prev.filter((p) => p !== f))}
                  disabled={busy}
                  aria-label={`${f.name} 빼기`}
                  data-tip="빼기"
                  data-tip-align="end"
                  className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-red-100 hover:text-red-800 focus-visible:bg-red-100 focus-visible:text-red-800 disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-muted motion-reduce:transition-none"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="max-w-3xl text-xs text-muted">
        PDF·Word docx·한글 hwp·hwpx·txt·csv, 파일당 4MB까지. 구글 폼 응답 CSV는 한 줄이 한 건이 됩니다. 스캔본 PDF와 사진 png·jpg·webp는
        업로드된 파일 카드의 [Run OCR]로 이 브라우저 안에서 읽습니다. 사진과 4MB 넘는 파일은 서버로 보내지 않습니다. 배포용 hwp는 읽지 못합니다.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy || files.length === 0} onClick={upload} className={primary}>
          {sending ? "올리는 중…" : "파일 업로드"}
        </button>
        {files.length === 0 && <span className="text-xs text-muted">파일을 먼저 고르세요</span>}
      </div>
    </div>
  );
}

// 미리보기 한 줄: 줄 글(원래 띄어쓰기 그대로) 안에서 낱말을 차례로 찾아, 확신 낮은 낱말만 표시한다.
// 낱말마다 빈칸을 끼워 넣으면 한국어가 음절마다 떨어져 보였다("사 건 번호") — 붙이는 글과 같은 모양으로 보여 준다 (ADR-032 보완)
function pieces(line: OcrLine): { text: string; low: boolean; confidence: number }[] {
  const text = line.text || " ";
  const out: { text: string; low: boolean; confidence: number }[] = [];
  let at = 0;
  for (const w of line.words) {
    if (!w.text) continue;
    const i = text.indexOf(w.text, at);
    if (i < 0) continue;
    if (i > at) out.push({ text: text.slice(at, i), low: false, confidence: 100 });
    out.push({ text: w.text, low: w.confidence < LOW_CONFIDENCE, confidence: w.confidence });
    at = i + w.text.length;
  }
  if (at < text.length) out.push({ text: text.slice(at), low: false, confidence: 100 });
  return out;
}

// 파일 하나의 글자 인식: 언어 고르기 → 인식(쪽마다 진행 · 취소) → 쪽별 미리보기(확신 낮은 낱말 표시) → 대조 확인 → 원문에 붙이기
function OcrBox({
  engine,
  name,
  file,
  driveId,
  language,
  onStart,
  onAttach,
}: {
  engine: OcrEngine;
  name: string;
  file?: File;
  driveId?: string;
  language: string;
  onStart: () => void;
  onAttach: (block: string) => void;
}) {
  const [langs, setLangs] = useState<OcrLang[]>(() => engine.langsFor(language || null));
  const [layout, setLayout] = useState<OcrLayout>("auto");
  const [step, setStep] = useState<"idle" | "download" | "running" | "done" | "error">("idle");
  const [progress, setProgress] = useState<OcrProgress | null>(null);
  const [result, setResult] = useState<OcrResult | null>(null);
  const [error, setError] = useState("");
  const [checked, setChecked] = useState(false);
  const [blob, setBlob] = useState<Blob | null>(file ?? null); // 드라이브 파일은 받은 뒤 메모리에만
  const abort = useRef<AbortController | null>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const reveal = useRef(false); // 인식이 막 끝났을 때만 결과로 옮긴다 (다시 그릴 때마다 움직이지 않게)

  useEffect(() => {
    const ref = abort;
    return () => ref.current?.abort(); // 화면을 떠나면 멈춘다
  }, []);

  // 인식이 끝나면 이 파일의 결과 미리보기로 부드럽게 옮기고(동작 줄이기 설정이면 바로), 제목에 초점을 둔다 (ADR-036)
  useEffect(() => {
    if (step !== "done" || !reveal.current) return;
    reveal.current = false;
    const el = resultHeading.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    el.focus({ preventScroll: true });
  }, [step]);

  async function start() {
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    onStart();
    setResult(null);
    setChecked(false);
    setError("");
    setProgress(null);
    try {
      let source = blob;
      if (!source) {
        setStep("download");
        const { fetchDriveFile } = await import("@/lib/ocr/drive-download");
        source = await fetchDriveFile(driveId!, ctrl.signal);
        setBlob(source);
      }
      setStep("running");
      const r = await engine.recognizeFile(source, name, { langs, layout, signal: ctrl.signal, onProgress: setProgress });
      if (ctrl.signal.aborted) return;
      reveal.current = true;
      setResult(r);
      setStep("done");
    } catch (e) {
      if (ctrl.signal.aborted) return;
      setError((e as Error).message || "알 수 없는 오류");
      setStep("error");
    }
  }

  function cancel() {
    abort.current?.abort();
    setStep("idle");
    setProgress(null);
  }

  // 원본과 대조하라고 원본 파일을 새 탭으로 연다 (이 브라우저 안의 주소 — 밖으로 보내지 않음)
  function openOriginal() {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  const running = step === "download" || step === "running";
  const hasText = !!result && result.pages.some((p) => p.text.trim() !== "");
  const lowCount =
    result?.pages.reduce((n, p) => n + p.lines.reduce((m, l) => m + l.words.filter((w) => w.confidence < LOW_CONFIDENCE).length, 0), 0) ?? 0;

  return (
    <div className="mt-3 rounded-lg border border-line-strong bg-canvas/50 p-3 text-[13px]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="min-w-0 truncate font-medium">{name}</span>
        <span className="text-xs text-muted">{file ? "올린 파일" : "드라이브 파일"} · 글자 인식은 이 브라우저 안에서만</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-xs text-muted">인식 언어</span>
        {OCR_LANGS.map((l) => (
          <label key={l.value} className="flex items-center gap-1">
            <input
              type="checkbox"
              className="accent-ink"
              disabled={running}
              checked={langs.includes(l.value)}
              onChange={(e) => setLangs((prev) => (e.target.checked ? [...prev, l.value] : prev.filter((v) => v !== l.value)))}
            />
            {l.label}
          </label>
        ))}
        <label className="flex items-center gap-1 text-xs text-muted">
          글자 배치
          <select
            value={layout}
            disabled={running}
            onChange={(e) => setLayout(e.target.value as OcrLayout)}
            className="h-7 rounded-md border border-line-strong bg-white px-1.5 text-[13px] text-ink"
            title="결과가 이상하면 다른 배치로 다시 읽어 보세요"
          >
            <option value="auto">자동 — PDF는 문서, 사진은 한 덩어리</option>
            <option value="document">문서 — 스캔한 서류, 줄 단위</option>
            <option value="block">한 덩어리 — 사진·짧은 글</option>
          </select>
        </label>
        {running ? (
          <button type="button" onClick={cancel} className={secondary}>
            취소
          </button>
        ) : (
          <button
            type="button"
            disabled={langs.length === 0}
            onClick={start}
            aria-label={`${name} ${step === "idle" ? "Run OCR" : "다시 읽기"}`}
            className={secondary}
          >
            {step === "idle" ? "Run OCR" : "다시 읽기"}
          </button>
        )}
        {blob && (
          <button type="button" onClick={openOriginal} className="text-xs text-muted underline hover:text-ink">
            원본 파일 열기
          </button>
        )}
      </div>

      {running && (
        <div className="mt-2" role="status">
          <p className="text-xs text-muted">{progressText(step, progress)}</p>
          {progress && progress.pages > 0 && (
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
              <div className="h-full bg-ink" style={{ width: `${Math.round((progress.page / progress.pages) * 100)}%` }} />
            </div>
          )}
        </div>
      )}
      {step === "error" && <p className="mt-2 text-xs text-red-700">글자를 인식하지 못했습니다: {error}</p>}

      {result && step === "done" && (
        <div className="mt-3 space-y-2">
          {/* 인식이 끝나면 여기로 옮기고 초점을 둔다 (ADR-036) */}
          <h3 ref={resultHeading} tabIndex={-1} className="scroll-mt-4 text-[13px] font-semibold outline-none">
            글자 인식 결과 미리보기<span className="sr-only"> · {name}</span>
          </h3>
          <p className="text-xs text-muted">
            {result.pages.length}쪽 읽음
            {result.truncated && ` — 전체 ${result.totalPages}쪽 중 앞 ${result.pages.length}쪽만 읽었습니다. 나머지 쪽은 원본에서 직접 확인하세요`}
            {lowCount > 0 && ` · 확신이 낮은 낱말 ${lowCount}개를 색으로 표시 · 표시는 미리보기에만, 붙이는 글은 인식된 그대로`}
          </p>
          {!hasText ? (
            <p className="text-xs text-warn">인식된 글자가 없습니다. 언어를 바꿔 다시 읽거나 원본을 직접 확인하세요.</p>
          ) : (
            <>
              <div className="max-h-80 space-y-3 overflow-auto rounded-[10px] border border-line bg-white p-3">
                {result.pages.map((p) => (
                  <section key={p.page}>
                    <p className="mb-1 text-xs text-muted">
                      {p.page}쪽 · 평균 확신도 {Math.round(p.confidence)}
                    </p>
                    <div className="whitespace-pre-wrap break-words font-serif text-[14px] leading-[1.7]">
                      {p.lines.length === 0 ? (
                        <span className="text-muted">글자 없음</span>
                      ) : (
                        p.lines.map((line, i) => (
                          <div key={i}>
                            {pieces(line).map((piece, j) =>
                              piece.low ? (
                                <mark
                                  key={j}
                                  className="rounded bg-[#FDE7DA] px-0.5 text-warn"
                                  title={`확신도 ${Math.round(piece.confidence)} — 원본과 대조`}
                                >
                                  {piece.text}
                                </mark>
                              ) : (
                                <Fragment key={j}>{piece.text}</Fragment>
                              ),
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </section>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" className="size-4 accent-ink" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
                  원본 파일과 대조했습니다
                </label>
                <button type="button" disabled={!checked} onClick={() => onAttach(ocrBlock(name, result))} className={primary}>
                  원문에 붙이기
                </button>
              </div>
              <p className="text-xs text-muted">
                붙이면 원문 끝에 “[글자 인식 결과 · {name} · …쪽 · 원본과 대조 필요]” 머리줄과 함께 인식된 글이 그대로 이어집니다. 저장한 뒤에는 고칠 수
                없습니다.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function progressText(step: string, p: OcrProgress | null) {
  if (step === "download") return "드라이브에서 파일을 받는 중…";
  if (!p || p.stage === "load") return "글자 인식 준비 중… 처음에는 언어 자료를 받느라 오래 걸릴 수 있습니다";
  if (p.stage === "render") return `${p.page}/${p.pages}쪽 그리는 중…`;
  return `${p.page}/${p.pages}쪽 글자 인식 중…`;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-0.5 block text-xs text-muted">{label}</span>
      {children}
    </label>
  );
}
