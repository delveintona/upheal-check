import "server-only";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { parseSummaryItems } from "@/lib/summary-parse";

// 원문 요약 (ADR-061) — 실무자가 버튼을 눌렀을 때만 그 사건의 원문을 Supabase Edge Function(summarize)을 거쳐 Google Gemini로 보내 요약을 받는다 (ADR-062).
// 원문(raw_text)은 고치지 않고, 요약은 참고용으로 따로 보인다. 번역·조력 여부 판단은 하지 않는다.
// 지금은 가상·비식별 데이터로만 쓴다. Gemini 키는 Supabase Secrets에만 있다. 요약은 Supabase가 아니라 이 컴퓨터의 파일(.local-data)에만 둔다.

const MAX_CHARS = 300_000; // 아주 긴 원문만 앞부분 — 보통은 전부 보낸다
const STORE = path.join(process.cwd(), ".local-data", "summaries.json");

const SYSTEM = `당신은 난민 법률지원 단체 실무자가 인테이크 원문을 빨리 파악하도록 돕는 요약 도구입니다.
규칙:
- 원문에 적힌 사실만 씁니다. 없는 내용을 추측하거나 덧붙이지 않습니다.
- 법적 판단, 난민 인정 가능성, 조력 여부·우선순위 판단은 절대 하지 않습니다. "시급하다", "근거가 충분하다", "검토 가능하다" 같은 결론도 쓰지 않습니다. 대신 실무자가 스스로 판단할 수 있도록 원문에 있는 사실과 단서(기한, 구금, 제출 서류, 구체적 진술, 빠진 정보)를 있는 그대로 보여 줍니다.
- 번역하지 않고 한국어로 씁니다. 이름·주소·연락처 같은 식별 정보는 쓰지 않습니다.
- 마크다운 기호를 쓰지 않습니다.
- 반드시 아래 JSON만 출력합니다(설명·코드블록 금지). 항목은 이 7개를 이 순서로 모두 넣습니다.
  {"items":[{"label":"신청인","text":"…","quote":"…"},{"label":"박해 주장",…},{"label":"입국·체류",…},{"label":"절차",…},{"label":"시급 단서",…},{"label":"뒷받침 자료",…},{"label":"빠진 정보",…}]}
- text: 필수 내용만 한 문장(40자 안팎)으로 씁니다. 핵심 낱말은 **굵게**, 위험·긴급·확인 필요(구금, 기한, 체류 만료, 통지 안 됨, 빠진 중요 항목)는 !!빨간 글씨!!로 감쌉니다(항목마다 한두 곳만). 배경·세부 일정·가족·학력·경력은 뺍니다. 원문에 없으면 "원문에 없음".
- quote: 그 내용의 근거가 되는 원문 구절을 한 글자도 바꾸지 말고 그대로 복사합니다(60자 이내, 한 줄 안에서). 원문에 없으면 빈 문자열.
- 항목별 내용:
  신청인: 국적·성별·연령대 / 박해 주장: 핵심 사유와 사건 한두 가지 / 입국·체류: 입국 시기와 현재 체류 상태
  절차: 현재 단계(신청·이의신청·소송 등)와 결과 통지 여부
  시급 단서: 시간이 걸린 일을 가르는 사실만 — 구금 언급, 결과 통지일·불복 기한, 체류 만료일, 출국 위험 언급. 없으면 "원문에 없음".
  뒷받침 자료: 원문에 적힌 제출 서류·증거·구체적 진술(날짜·장소·사람·사건)이 있는지 사실만. 많고 적음을 평가하지 않습니다.
  빠진 정보: 검토 전에 신청인에게 물어봐야 할 비어 있는 중요한 항목(예: 통지일, 체류자격, 박해 시기). 항목은 쉼표로 이어 씁니다.`;

export type SummaryResult = { ok: true; text: string; cached: boolean; at: string } | { ok: false; message: string };

type Store = Record<string, { text: string; at: string }>;

async function readStore(): Promise<Store> {
  try {
    return JSON.parse(await readFile(STORE, "utf8")) as Store;
  } catch {
    return {};
  }
}

async function writeStore(store: Store) {
  try {
    await mkdir(path.dirname(STORE), { recursive: true });
    await writeFile(STORE, JSON.stringify(store, null, 2), "utf8");
  } catch {
    // 파일을 쓸 수 없는 곳(배포 서버)이면 저장만 건너뛴다 — 요약은 그대로 보여 준다
  }
}

// 근거 구절이 원문에 정말 있는지 확인한다 — 공백·줄바꿈 차이는 무시. 없으면 근거를 버려 틀린 근거를 보이지 않는다.
const squash = (t: string) => t.replace(/\s+/g, "");
// 근거 구절을 원문 속 글자 그대로(한 줄 안, 공백 차이만 허용)로 찾아 돌려준다. 없으면 "" — 틀린 근거를 보이지 않는다.
// 화면에서 원본 탭의 그 자리를 표시하려면 원문과 글자가 똑같아야 한다.
function exactIn(quote: string, raw: string): { quote: string; source: string } {
  const chars = [...squash(quote)];
  const none = { quote: "", source: "" };
  if (chars.length < 4) return none;
  const esc = chars.map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  try {
    const m = new RegExp(esc.join("[ \\t]*")).exec(raw);
    if (!m) return none;
    let source = "";
    for (const line of raw.slice(0, m.index).split("\n")) {
      const h = line.trim().match(/^\[\d+\s*\/\s*\d+\s+(.{1,200}?)\]$/);
      if (h) source = h[1];
    }
    return { quote: m[0], source };
  } catch {
    return none;
  }
}

function checked(text: string, raw: string): string {
  const items = parseSummaryItems(text).map((i) => ({ label: i.label, text: i.text, ...exactIn(i.quote.trim(), raw) }));
  return items.length > 0 ? JSON.stringify({ items }) : text; // 항목을 못 찾으면 받은 글 그대로 둔다
}

// 요약은 Supabase Edge Function(summarize)이 Gemini에 보낸다 — Gemini 키는 그 함수의 Secrets에만 있다 (ADR-062).
// 앱은 키를 알 수 없어서 기능이 켜져 있는지는 호출해 봐야 안다.
export const summaryEnabled = () => true;

// 저장된 요약만 꺼낸다 (API를 부르지 않는다)
export async function savedSummary(intakeId: string, raw: string): Promise<{ text: string; at: string } | null> {
  const hit = (await readStore())[`${intakeId}:${hash(raw)}`];
  return hit ?? null;
}

const hash = (raw: string) => createHash("sha256").update(raw).digest("hex").slice(0, 16);

export async function summarizeRaw(intakeId: string, raw: string, force = false): Promise<SummaryResult> {
  const id = `${intakeId}:${hash(raw)}`; // 원문이 바뀌면 새로 요약한다
  const store = await readStore();
  if (!force && store[id]) return { ok: true, text: store[id].text, cached: true, at: store[id].at };

  const supabase = await createClient();
  const { data, error } = await supabase.functions.invoke<{ text?: string; finishReason?: string | null }>("summarize", {
    body: { system: SYSTEM, raw: raw.slice(0, MAX_CHARS) },
  });
  if (error) {
    let detail: string | undefined;
    if (error instanceof FunctionsHttpError) {
      const res = error.context as Response;
      if (res.status === 404) return { ok: false, message: "요약 함수가 아직 배포되지 않았습니다 (관리자 문의)" };
      detail = ((await res.json().catch(() => null)) as { error?: string } | null)?.error;
      if (res.status === 503) return { ok: false, message: "요약 기능이 꺼져 있습니다. Supabase에 GEMINI_API_KEY가 설정돼야 합니다." };
    }
    console.error("[요약 호출]", error instanceof FunctionsHttpError ? (error.context as Response).status : error.message); // 본문에 원문이 섞일 수 있어 상태만
    return { ok: false, message: detail ?? "요약하지 못했습니다. 잠시 뒤 다시 시도하세요." };
  }
  const text = (data?.text ?? "").trim();
  if (!text) {
    console.error("[요약 호출] 빈 응답", data?.finishReason);
    return {
      ok: false,
      message: data?.finishReason === "MAX_TOKENS" ? "요약이 길어져 끊겼습니다. 다시 시도하세요." : "요약 결과가 비어 있습니다. 다시 시도하세요.",
    };
  }
  const at = new Date().toISOString();
  const result = checked(text, raw);
  store[id] = { text: result, at };
  await writeStore(store);
  return { ok: true, text: result, cached: false, at };
}
