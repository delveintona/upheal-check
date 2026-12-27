"use client";

import { useEffect, useRef, useState } from "react";
import { QUESTION_BY_ID } from "@/lib/intake-schema";
import { fetchDriveFile } from "@/lib/ocr/drive-download";

// 접수 정보의 "올린 문서" (ADR-066·069). 서류를 올리는 곳이 둘이다:
//   드라이브에 올리기 — 우리 단체 구글 드라이브의 사건 폴더(…/<접수번호>/추가 서류)로 들어간다. 서비스 계정이 그 폴더의 편집자여야 한다.
//   사이트에 보관 — Supabase 비공개 저장소. 드라이브를 쓰지 않거나 연결하지 못했을 때.
// 가상·비식별 파일만, 한 파일 4MB. 지우기·고치기는 없다.
type CaseFile = { id: string; name: string; size: number; question_id: string | null; created_at: string; drive_id?: string };

const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);
const EXT_TYPE: Record<string, string> = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", txt: "text/plain;charset=utf-8" };

export function CaseFilesBox({ intakeId }: { intakeId: string }) {
  const [files, setFiles] = useState<CaseFile[] | null>(null);
  const [ready, setReady] = useState(true);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<"drive" | "site" | null>(null);
  const driveInput = useRef<HTMLInputElement>(null);
  const siteInput = useRef<HTMLInputElement>(null);

  async function load() {
    try {
      const res = await fetch(`/api/intakes/${intakeId}/files`, { cache: "no-store" });
      const data = (await res.json()) as { files?: CaseFile[]; ready?: boolean };
      setFiles(data.files ?? []);
      setReady(data.ready !== false);
    } catch {
      setFiles([]);
    }
  }
  useEffect(() => {
    let alive = true;
    fetch(`/api/intakes/${intakeId}/files`, { cache: "no-store" })
      .then((r) => r.json() as Promise<{ files?: CaseFile[]; ready?: boolean }>)
      .then((d) => {
        if (!alive) return;
        setFiles(d.files ?? []);
        setReady(d.ready !== false);
      })
      .catch(() => alive && setFiles([]));
    return () => {
      alive = false;
    };
  }, [intakeId]);

  // 드라이브는 한 파일씩 올린다 — 함수가 파일 하나를 받는다
  async function uploadDrive(list: File[]) {
    if (list.length === 0) return;
    setBusy("drive");
    setMsg(null);
    let where = "";
    let done = 0;
    try {
      for (const f of list) {
        const fd = new FormData();
        fd.append("file", f, f.name);
        const res = await fetch(`/api/intakes/${intakeId}/files/drive`, { method: "POST", body: fd });
        const data = (await res.json().catch(() => null)) as { ok?: boolean; message?: string; where?: string } | null;
        if (!res.ok || !data?.ok) {
          setMsg({ ok: false, text: `${f.name}: ${data?.message ?? "올리지 못했습니다."}` });
          break;
        }
        where = data.where ?? where;
        done++;
      }
      if (done > 0) setMsg({ ok: true, text: `${done}개를 드라이브에 올렸습니다${where ? ` (${where})` : ""}.` });
      await load();
    } catch {
      setMsg({ ok: false, text: "올리지 못했습니다. 네트워크를 확인하세요." });
    } finally {
      setBusy(null);
      if (driveInput.current) driveInput.current.value = "";
    }
  }

  async function uploadSite(list: File[]) {
    if (list.length === 0) return;
    setBusy("site");
    setMsg(null);
    const fd = new FormData();
    for (const f of list) fd.append("files", f, f.name);
    try {
      const res = await fetch(`/api/intakes/${intakeId}/files`, { method: "POST", body: fd });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
      setMsg(res.ok ? { ok: true, text: `${list.length}개를 사이트에 보관했습니다.` } : { ok: false, text: data?.message ?? "올리지 못했습니다." });
      await load();
    } catch {
      setMsg({ ok: false, text: "올리지 못했습니다. 네트워크를 확인하세요." });
    } finally {
      setBusy(null);
      if (siteInput.current) siteInput.current.value = "";
    }
  }

  // 드라이브 문서는 로그인 세션으로 드라이브에서 받아 새 탭에 연다 (확인 대기의 파일 열기와 같은 방식, 받은 파일은 잠시 뒤 지운다)
  async function openDrive(f: CaseFile) {
    if (!f.drive_id) return;
    setMsg(null);
    try {
      const blob = await fetchDriveFile(f.drive_id);
      const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
      const type = EXT_TYPE[ext];
      const url = URL.createObjectURL(type ? new Blob([blob], { type }) : blob);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      if (type) {
        const w = window.open(url, "_blank");
        if (w) w.opener = null;
        else setMsg({ ok: false, text: "브라우저가 새 탭을 막았습니다. 팝업을 허용하세요." });
      } else {
        const a = document.createElement("a");
        a.href = url;
        a.download = f.name;
        a.click();
      }
    } catch (e) {
      setMsg({ ok: false, text: `파일을 열지 못했습니다. ${(e as Error).message}` });
    }
  }

  const btn = "inline-flex h-8 cursor-pointer items-center rounded-lg px-3 text-xs font-medium";
  return (
    <section aria-label="올린 문서" className="mt-5">
      <h3 className="mb-2 text-sm font-semibold">
        올린 문서 {files && files.length > 0 && <span className="font-normal tabular-nums text-muted">{files.length}</span>}
      </h3>
      {files === null && <p className="text-[13px] text-muted">불러오는 중…</p>}
      {files && files.length === 0 && <p className="text-[13px] text-muted">올린 문서가 없습니다.</p>}
      {files && files.length > 0 && (
        <ul className="divide-y divide-line-soft rounded-lg border border-line bg-white">
          {files.map((f) => (
            <li key={f.id} className="flex items-start justify-between gap-2 px-3 py-2">
              <div className="min-w-0">
                <p className="break-all text-[13px] text-ink">{f.name}</p>
                <p className="text-xs text-muted">
                  {f.drive_id ? "드라이브 · " : "사이트 보관 · "}
                  {kb(f.size)}
                  {f.question_id && QUESTION_BY_ID.get(f.question_id) ? ` · ${f.question_id} ${QUESTION_BY_ID.get(f.question_id)!.title}` : ""}
                </p>
              </div>
              {f.drive_id ? (
                <button
                  type="button"
                  onClick={() => openDrive(f)}
                  aria-label={`${f.name} 열기`}
                  className="flex h-7 shrink-0 items-center whitespace-nowrap rounded-lg border border-line-strong bg-white px-2.5 text-xs font-medium hover:bg-canvas"
                >
                  열기
                </button>
              ) : (
                <a
                  href={`/api/intakes/${intakeId}/files/${f.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${f.name} 열기`}
                  className="flex h-7 shrink-0 items-center whitespace-nowrap rounded-lg border border-line-strong bg-white px-2.5 text-xs font-medium hover:bg-canvas"
                >
                  열기
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className={`${btn} bg-ink text-white hover:bg-accent-dark ${busy ? "pointer-events-none opacity-60" : ""}`}>
          {busy === "drive" ? "드라이브에 올리는 중…" : "드라이브에 올리기"}
          <input ref={driveInput} type="file" multiple disabled={!!busy} onChange={(e) => uploadDrive(Array.from(e.target.files ?? []))} className="sr-only" />
        </label>
        {ready && (
          <label className={`${btn} border border-line-strong bg-white text-ink hover:bg-canvas ${busy ? "pointer-events-none opacity-60" : ""}`}>
            {busy === "site" ? "보관하는 중…" : "사이트에 보관"}
            <input ref={siteInput} type="file" multiple disabled={!!busy} onChange={(e) => uploadSite(Array.from(e.target.files ?? []))} className="sr-only" />
          </label>
        )}
      </div>
      <p className="mt-1 text-xs text-muted">한 파일 4MB · 가상·비식별 파일만 · 드라이브는 우리 단체 폴더의 사건 폴더(추가 서류)로 들어갑니다.</p>
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={`mt-1 text-xs ${msg.ok ? "text-ok" : "text-danger"}`}>
          {msg.text}
        </p>
      )}
    </section>
  );
}
