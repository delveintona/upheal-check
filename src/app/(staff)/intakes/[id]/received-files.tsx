"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { loadDriveFileNames } from "@/app/(staff)/case-actions";
import type { Attachment } from "@/lib/intakes";
import { fetchDriveFile } from "@/lib/ocr/drive-download";

// 인테이크와 함께 받은 파일 목록 (ADR-037). 원문은 원본 보기에, 파일은 여기서.
// 드라이브 파일만 다시 받을 수 있다 — 실무자 브라우저가 로그인 세션으로 직접 받아(ADR-032) 새 탭에 연다.
// 받은 파일은 메모리(blob 주소)에만 두고 잠시 뒤 지운다. 직접 올린 파일은 이름만 남아 있다(파일은 저장하지 않음).

// 브라우저가 바로 보여 주는 형식 — 나머지는 파일 이름 그대로 내려받는다
const VIEWABLE: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  txt: "text/plain;charset=utf-8",
};
const REVOKE_AFTER_MS = 60_000;

// 드라이브 전체 목록은 한 번 받아 1분 동안 같이 쓴다 — 사건을 바꿔 열 때마다 드라이브를 다시 훑지 않게
let driveNames: { at: number; promise: ReturnType<typeof loadDriveFileNames> } | null = null;
function driveNamesOnce() {
  if (!driveNames || Date.now() - driveNames.at > 60_000) {
    driveNames = { at: Date.now(), promise: loadDriveFileNames().catch(() => []) };
  }
  return driveNames.promise;
}

// 이 사건의 파일 전부 (이름만): 드라이브 사건 폴더의 모든 파일(한글 서식뿐 아니라 스캔본·사진도) + 가져오면서 기록된 파일(올린 파일 포함).
// 같은 드라이브 파일은 한 번만. 드라이브를 못 읽으면 기록된 파일만 보인다. 불러오는 동안 loading.
export function useCaseFiles(caseNo: string, attached: Attachment[]) {
  const [res, setRes] = useState<{ key: string; files: Attachment[] } | null>(null);
  useEffect(() => {
    let alive = true;
    const want = caseNo.normalize("NFC");
    driveNamesOnce().then((all) => {
      if (!alive) return;
      const files = all
        .filter((f) => f.caseNo === want)
        .map((f): Attachment => ({ source: "drive", name: f.name, drive_id: f.id }));
      setRes({ key: caseNo, files });
    });
    return () => {
      alive = false;
    };
  }, [caseNo]);
  const files = useMemo(() => {
    const out = res?.key === caseNo ? [...res.files] : [];
    const ids = new Set(out.map((f) => f.drive_id));
    for (const a of attached) if (!(a.drive_id && ids.has(a.drive_id))) out.push(a);
    return out;
  }, [res, caseNo, attached]);
  return { files, loading: res?.key !== caseNo };
}

// 함께 받은(가져오면서 기록된) 파일만 — 드라이브 전체 이름은 서류 체크 옆에 작게 따로 보인다
export function ReceivedFiles({ files, id }: { files: Attachment[]; id?: string }) {
  return (
    <div id={id} tabIndex={-1} className="scroll-mt-4 px-4 py-3 outline-none">
      {files.length === 0 ? (
        <p className="text-muted">함께 받은 파일이 없습니다.</p>
      ) : (
        <>
          <p className="mb-1.5 text-muted">함께 받은 파일 {files.length}개</p>
          <FileList files={files} />
        </>
      )}
    </div>
  );
}

// 파일 목록만 (제목 없이) — 서류 체크 칸 옆에서 쓴다. extra: 파일 아래에 덧붙일 것(예: 서류 체크 버튼)
export function FileList({ files, extra }: { files: Attachment[]; extra?: (file: Attachment) => ReactNode }) {
  return (
    <ul className="space-y-2.5">
      {files.map((f, i) => (
        <FileRow key={`${i}-${f.name}`} file={f} extra={extra?.(f)} />
      ))}
    </ul>
  );
}

function FileRow({ file, extra }: { file: Attachment; extra?: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fallback, setFallback] = useState<string | null>(null); // 새 탭이 막혔을 때 누를 주소
  const urls = useRef<string[]>([]);
  const abort = useRef<AbortController | null>(null);

  // 화면을 떠나면 받던 것을 멈추고 남은 blob 주소를 지운다
  useEffect(
    () => () => {
      abort.current?.abort();
      for (const u of urls.current) URL.revokeObjectURL(u);
    },
    [],
  );

  const driveId = file.source === "drive" ? file.drive_id : undefined;

  async function openFile() {
    if (!driveId) return;
    setBusy(true);
    setError(null);
    setFallback(null);
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      const blob = await fetchDriveFile(driveId, ctrl.signal);
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
      const type = VIEWABLE[ext];
      // 함수가 형식을 비워 보내도 이름으로 보이게 맞춘다
      const url = URL.createObjectURL(type ? new Blob([blob], { type }) : blob);
      urls.current.push(url);
      setTimeout(() => {
        URL.revokeObjectURL(url);
        urls.current = urls.current.filter((u) => u !== url);
        setFallback((f) => (f === url ? null : f));
      }, REVOKE_AFTER_MS);
      if (type) {
        const w = window.open(url, "_blank");
        if (w) w.opener = null;
        else setFallback(url); // 팝업이 막히면 직접 누를 수 있게
      } else {
        const a = document.createElement("a");
        a.href = url;
        a.download = file.name;
        a.click();
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message || "알 수 없는 오류");
    } finally {
      if (abort.current === ctrl) abort.current = null;
      setBusy(false);
    }
  }

  return (
    <li className="space-y-1">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="break-all text-ink">{file.name}</p>
          <p className="text-xs text-muted">
            {file.source === "drive" ? "드라이브" : "올린 파일"}
            {!driveId && " · 이름만 남아 있어 열 수 없습니다"}
          </p>
        </div>
        {driveId && (
          <button
            type="button"
            onClick={openFile}
            disabled={busy}
            aria-label={`${file.name} 열기`}
            className="h-7 shrink-0 whitespace-nowrap rounded-lg border border-line-strong bg-white px-2.5 text-xs font-medium hover:bg-canvas disabled:opacity-60"
          >
            {busy ? "받는 중…" : "열기"}
          </button>
        )}
      </div>
      {extra}
      {fallback && (
        <p className="text-xs">
          브라우저가 새 탭을 막았습니다.{" "}
          <a href={fallback} target="_blank" rel="noopener" className="font-medium text-ink underline underline-offset-2">
            여기를 눌러 여세요
          </a>
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-red-700">
          파일을 열지 못했습니다. {error}
        </p>
      )}
    </li>
  );
}

// 서류를 정리하는 칸에서 받은 파일 목록으로 내려가는 짧은 안내 — 파일이 없으면 그리지 않는다
export type FilesRef = { count: number; targetId: string; where: string };

export function FilesNote({ files }: { files?: FilesRef }) {
  if (!files || files.count === 0) return null;
  return (
    <button
      type="button"
      onClick={() => {
        const el = document.getElementById(files.targetId);
        el?.scrollIntoView({ block: "start", behavior: "smooth" });
        el?.focus({ preventScroll: true });
      }}
      className="text-xs text-ink-soft underline underline-offset-2 hover:no-underline"
    >
      받은 파일 {files.count}개 · {files.where}에서 열기
    </button>
  );
}
