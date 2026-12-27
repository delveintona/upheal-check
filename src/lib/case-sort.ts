import { ITEM_LABELS } from "./classify";
import { STATUSES, type Status } from "./types";

// 사건 목록 머리글 정렬과 충족/불충족 요건 표시 (ADR-034).
// 브라우저에서 보이는 순서·글자만 바꾼다 — 사건 데이터는 건드리지 않는다.

export type SortKey = "case" | "status" | "received" | "due";
export type SortDir = "asc" | "desc";
export type Sort = { key: SortKey; dir: SortDir } | null; // null = 기본 순서 (구금 먼저 · 최근 접수 순)
export type ReqView = "off" | "missing" | "found"; // 요건 표시: 꺼짐 · 불충족 요건 · 충족 요건

// 첫 클릭 방향 — 셋 다 오름차순(사건 번호 작은 순 · 업무 흐름 순 · 접수 오래된 순)
const FIRST_DIR: Record<SortKey, SortDir> = { case: "asc", status: "asc", received: "asc", due: "asc" };

// 같은 머리글: 첫 방향 → 반대 방향 → 해제. 다른 머리글: 그 머리글의 첫 방향으로 새로.
export function nextSort(cur: Sort, key: SortKey): Sort {
  if (!cur || cur.key !== key) return { key, dir: FIRST_DIR[key] };
  if (cur.dir === FIRST_DIR[key]) return { key, dir: cur.dir === "asc" ? "desc" : "asc" };
  return null;
}

// 꺼짐 → 불충족 요건 → 충족 요건 → 꺼짐
export function nextReqView(v: ReqView): ReqView {
  return v === "off" ? "missing" : v === "missing" ? "found" : "off";
}

// 주소의 ?order=received-asc · ?show=missing (ADR-030처럼 새로고침·링크 공유 때 그대로)
export function sortParam(sort: Sort) {
  return sort ? `${sort.key}-${sort.dir}` : "";
}
export function parseSort(v: string | undefined): Sort {
  const m = v?.match(/^(case|status|received|due)-(asc|desc)$/);
  return m ? { key: m[1] as SortKey, dir: m[2] as SortDir } : null;
}
export function parseReqView(v: string | undefined): ReqView {
  return v === "missing" || v === "found" ? v : "off";
}

// 접수번호는 숫자 부분을 수로 비교한다 (예시-9 → 예시-10)
const collator = new Intl.Collator("ko", { numeric: true });
export function compareCaseNo(a: string, b: string) {
  return collator.compare(a, b);
}

type Sortable = { case_no: string; status: Status; received_at: string | null; deadline?: { left: number } | null };

// 접수일(YYYY-MM-DD)로 비교. 접수일이 없는 사건은 방향과 상관없이 맨 아래.
function byReceived(a: Sortable, b: Sortable, dir: SortDir) {
  if (!a.received_at || !b.received_at) return Number(!a.received_at) - Number(!b.received_at);
  const d = a.received_at < b.received_at ? -1 : a.received_at > b.received_at ? 1 : 0;
  return dir === "asc" ? d : -d;
}

export function sortRows<T extends Sortable>(rows: T[], sort: NonNullable<Sort>): T[] {
  const sign = sort.dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (sort.key === "case") return sign * compareCaseNo(a.case_no, b.case_no);
    if (sort.key === "status")
      // 상단 탭 순서(신규 → 검토 중 → 보완 요청 → 진행 중 → 종결). 같은 상태끼리는 방향과 상관없이 접수가 오래된 사건이 위로.
      return (
        sign * (STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status)) ||
        byReceived(a, b, "asc") ||
        compareCaseNo(a.case_no, b.case_no)
      );
    if (sort.key === "due") {
      // 기한이 가까운(지난 것 포함) 사건이 먼저. 기한이 없는 사건은 방향과 상관없이 맨 아래 (ADR-060)
      const da = a.deadline?.left;
      const db = b.deadline?.left;
      if (da === undefined || db === undefined) return Number(da === undefined) - Number(db === undefined) || compareCaseNo(a.case_no, b.case_no);
      return sign * (da - db) || compareCaseNo(a.case_no, b.case_no);
    }
    return byReceived(a, b, sort.dir) || sign * compareCaseNo(a.case_no, b.case_no);
  });
}

// 정렬 설명 — 목록 위 글자와 화면 읽기 프로그램 알림에 쓴다
const SORT_NOTE: Record<SortKey, Record<SortDir, string>> = {
  case: { asc: "사건 번호 작은 순", desc: "사건 번호 큰 순" },
  status: { asc: "상태 흐름 순 · 같은 상태는 접수 오래된 순", desc: "상태 흐름 거꾸로 · 같은 상태는 접수 오래된 순" },
  received: { asc: "접수 오래된 순", desc: "접수 최근 순" },
  due: { asc: "기한이 가까운 순 · 기한 없는 사건은 맨 아래", desc: "기한이 먼 순 · 기한 없는 사건은 맨 아래" },
};
export function sortNote(sort: Sort, closed = false) {
  if (!sort) return closed ? "최근 종결 순" : "구금 먼저 · 최근 접수 순";
  return SORT_NOTE[sort.key][sort.dir];
}

// 6칸(언제·어디서·누가·무엇을·왜·서류) → 찾은 항목·못 찾은 항목의 칸 번호
export function reqSplit(cells: boolean[]) {
  const found: number[] = [];
  const missing: number[] = [];
  cells.forEach((on, i) => (on ? found : missing).push(i));
  return { found, missing };
}

const names = (idx: number[]) => idx.map((i) => ITEM_LABELS[i]).join("·");

// 요건 칸 한 줄의 전체 글 — 말줄임으로 잘릴 때 툴팁(title)으로 보여 준다
export function reqText(cells: boolean[], view: ReqView) {
  const { found, missing } = reqSplit(cells);
  if (view === "missing") return missing.length ? `원문에서 못 찾음: ${names(missing)}` : "모든 요건 충족";
  if (view === "found") return found.length ? `원문에서 찾음: ${names(found)}` : "충족 요건 없음";
  return `찾음: ${names(found) || "없음"} / 못 찾음: ${names(missing) || "없음"}`;
}
