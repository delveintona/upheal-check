"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

// 상세정보 블록마다 저장 버튼이 따로라 저장을 빠뜨리기 쉽다 (ADR-037, QA 5).
// 블록마다 "저장됨 · 14:05" / "저장하지 않은 변경이 있습니다", 위에 저장 안 한 블록 목록, 창을 닫거나 새로 고칠 때 경고.
// 브라우저 메모리에만 둔다 — 저장하지 않고 새로 고치면 사라진다. 사건 내용은 담지 않는다(블록 이름·시각만).

export type SaveBlock = "tags" | "workflow" | "request";
export const SAVE_BLOCK_LABEL: Record<SaveBlock, string> = { tags: "정리 항목", workflow: "진행 상태", request: "보완 요청" };
const ORDER: SaveBlock[] = ["tags", "workflow", "request"];

// scope: 같은 사건을 가운데 패널(panel)과 사건 화면(page)에 동시에 열 수 있어 따로 센다
const dirty = new Set<string>(); // `${scope}|${intakeId}|${block}`
const savedAt = new Map<string, number>(); // `${intakeId}|${block}` — 저장은 어디서 했든 같은 사건이면 같다
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
  syncUnloadWarning();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

// 저장 안 한 변경이 있는가 — 가운데 패널 탭을 닫기 전에 물어볼 때 등 (scope·intakeId를 빼면 전체)
export function hasUnsavedChanges(scope?: string, intakeId?: string) {
  const prefix = scope === undefined ? "" : intakeId === undefined ? `${scope}|` : `${scope}|${intakeId}|`;
  for (const key of dirty) if (key.startsWith(prefix)) return true;
  return false;
}

export function markSaved(intakeId: string, block: SaveBlock) {
  savedAt.set(`${intakeId}|${block}`, Date.now());
  emit();
}

// 저장 결과(useActionState의 상태)가 새로 오면 한 번만: 성공이면 시각을 남기고 onSaved(가운데 패널 다시 불러오기)
export function useAfterSave(state: { ok: boolean }, intakeId: string, block: SaveBlock, onSaved?: () => void) {
  const seen = useRef(state);
  useEffect(() => {
    if (seen.current === state) return;
    seen.current = state;
    if (!state.ok) return;
    markSaved(intakeId, block);
    onSaved?.();
  }, [state, intakeId, block, onSaved]);
}

// 폼이 지금 값과 불러온 값이 다른지 알린다. 폼이 사라지면(탭 닫기 등) 지운다.
export function useReportDirty(scope: string, intakeId: string, block: SaveBlock, isDirty: boolean) {
  useEffect(() => {
    const key = `${scope}|${intakeId}|${block}`;
    if (isDirty === dirty.has(key)) return;
    if (isDirty) dirty.add(key);
    else dirty.delete(key);
    emit();
  }, [scope, intakeId, block, isDirty]);
  useEffect(
    () => () => {
      if (dirty.delete(`${scope}|${intakeId}|${block}`)) emit();
    },
    [scope, intakeId, block],
  );
}

// 창 닫기·새로 고침 경고 — 저장 안 한 블록이 하나라도 있을 때만 건다
let warning = false;
function onBeforeUnload(e: BeforeUnloadEvent) {
  e.preventDefault();
  e.returnValue = ""; // 예전 브라우저용
}
function syncUnloadWarning() {
  if (typeof window === "undefined") return;
  const need = dirty.size > 0;
  if (need === warning) return;
  warning = need;
  if (need) window.addEventListener("beforeunload", onBeforeUnload);
  else window.removeEventListener("beforeunload", onBeforeUnload);
}

const hhmm = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

// 블록 제목 오른쪽 작은 글 — 저장 안 한 변경이 먼저, 없으면 마지막 저장 시각
export function SaveStatus({ scope, intakeId, block }: { scope: string; intakeId: string; block: SaveBlock }) {
  const isDirty = useSyncExternalStore(
    subscribe,
    () => dirty.has(`${scope}|${intakeId}|${block}`),
    () => false,
  );
  const at = useSyncExternalStore(
    subscribe,
    () => savedAt.get(`${intakeId}|${block}`) ?? 0,
    () => 0,
  );
  if (isDirty)
    return (
      <span role="status" className="text-xs font-medium text-amber-700">
        저장하지 않은 변경이 있습니다
      </span>
    );
  if (at)
    return (
      <span role="status" className="text-xs text-[#1F6B3A]">
        저장됨 · {hhmm.format(new Date(at))}
      </span>
    );
  return null;
}

// 상세정보 맨 위 — 저장 안 한 블록 이름을 누르면 그 블록으로 내려간다
export function UnsavedNotice({
  scope,
  intakeId,
  targets,
}: {
  scope: string;
  intakeId: string;
  targets: Record<SaveBlock, string>; // 블록 → 요소 id
}) {
  const list = useSyncExternalStore(
    subscribe,
    () => ORDER.filter((b) => dirty.has(`${scope}|${intakeId}|${b}`)).join(","),
    () => "",
  );
  if (!list) return null;
  const blocks = list.split(",") as SaveBlock[];
  return (
    <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
      <p>
        저장하지 않은 변경:{" "}
        {blocks.map((b, i) => (
          <span key={b}>
            {i > 0 && ", "}
            <button
              type="button"
              onClick={() => document.getElementById(targets[b])?.scrollIntoView({ block: "start", behavior: "smooth" })}
              className="font-semibold underline underline-offset-2 hover:no-underline"
            >
              {SAVE_BLOCK_LABEL[b]}
            </button>
          </span>
        ))}
      </p>
      <p className="text-xs text-amber-800">블록마다 저장 버튼을 따로 눌러야 저장됩니다.</p>
    </div>
  );
}
