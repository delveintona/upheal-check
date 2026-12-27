// 요약 결과(JSON 글)를 항목으로 읽는다 — 서버(저장 전 확인)와 화면(저장된 옛 요약)이 같이 쓴다 (ADR-061).
// 모델이 따옴표를 닫지 않거나 중간에 끊긴 JSON을 보내도 항목을 건질 수 있게, 정상 읽기가 안 되면 항목 모양을 직접 찾는다.

export type SummaryItem = { label: string; text: string; quote: string };

const strip = (t: string) => t.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();

export function parseSummaryItems(text: string): SummaryItem[] {
  const cleaned = strip(text);
  try {
    const data = JSON.parse(cleaned.slice(cleaned.indexOf("{"), cleaned.lastIndexOf("}") + 1)) as { items?: { label?: unknown; text?: unknown; quote?: unknown }[] };
    const items = (data.items ?? []).map((i) => ({ label: String(i.label ?? ""), text: String(i.text ?? ""), quote: String(i.quote ?? "") }));
    if (items.length > 0) return items;
  } catch {
    // 아래에서 모양으로 찾는다
  }
  // 따옴표 안의 따옴표 등으로 깨진 경우: "label":"…","text":"…","quote":"…" 모양을 차례로 찾는다
  const out: SummaryItem[] = [];
  const re = /"label"\s*:\s*"(.*?)"\s*,\s*"text"\s*:\s*"([\s\S]*?)"\s*,\s*"quote"\s*:\s*"([\s\S]*?)"\s*(?=\}\s*(?:,|\]|$))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(cleaned))) out.push({ label: m[1], text: m[2].replace(/\\"/g, '"'), quote: m[3].replace(/\\"/g, '"') });
  return out;
}
