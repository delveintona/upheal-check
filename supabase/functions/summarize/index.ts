// Supabase Edge Function: summarize — 원문 요약 (ADR-061·062)
// 앱 서버가 보낸 지시문(system)과 원문(raw)을 Google Gemini로 보내 요약 글을 돌려준다. 저장하지 않는다.
// 호출자는 로그인한 staff여야 한다 — 호출자 토큰으로 profiles를 조회한다. service_role은 쓰지 않는다.
// Gemini 키는 앱(.env.local·Vercel)이 아니라 이 함수의 Secrets에만 둔다.
//
// 배포 (Supabase 프로젝트 관리자가, 저장소 루트에서 Supabase CLI로):
//   supabase link --project-ref <upheal 프로젝트 ref>
//   supabase secrets set GEMINI_API_KEY=<키> [GEMINI_MODEL=<모델 ID>]
//   supabase functions deploy summarize
// 주의: Gemini 무료 등급은 보낸 내용을 구글이 서비스 개선에 쓸 수 있다. 가상·비식별 데이터에서만 쓴다.

import { createClient } from "@supabase/supabase-js";

const MAX_RAW = 300_000;
const MODEL = Deno.env.get("GEMINI_MODEL") ?? "gemini-3.5-flash-lite"; // 모델 이름이 다르면 Secrets의 GEMINI_MODEL로 바꾼다 (AI Studio의 모델 ID 확인)

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST만 받습니다" }, 405);
  const authorization = req.headers.get("Authorization") ?? "";
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authorization } } });
  const { data } = await supabase.auth.getUser(authorization.replace(/^Bearer\s+/i, ""));
  if (!data.user) return json({ error: "로그인이 필요합니다" }, 401);
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user.id).maybeSingle();
  if (profile?.role !== "staff") return json({ error: "권한이 없습니다" }, 403);

  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) return json({ error: "GEMINI_API_KEY가 설정되지 않았습니다" }, 503);

  let body: { system?: string; raw?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "잘못된 요청입니다" }, 400);
  }
  if (typeof body.system !== "string" || typeof body.raw !== "string" || body.raw.length === 0) return json({ error: "잘못된 요청입니다" }, 400);

  // 항목 모양(JSON)을 구글이 지키게 한다 — 따옴표가 깨진 글이 오는 것을 막는다
  const schema = {
    type: "OBJECT",
    properties: {
      items: { type: "ARRAY", items: { type: "OBJECT", properties: { label: { type: "STRING" }, text: { type: "STRING" }, quote: { type: "STRING" } }, required: ["label", "text", "quote"] } },
    },
    required: ["items"],
  };
  const call = (thinking: boolean, withSchema: boolean) =>
    fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: body.system }] },
        contents: [{ role: "user", parts: [{ text: `다음은 인테이크 원문입니다.

<원문>
${body.raw!.slice(0, MAX_RAW)}
</원문>` }] }],
        // 생각 과정에 토큰을 쓰지 않게 끈다 — 모델이 이 설정을 받지 않으면(400) 설정 없이 다시 부른다
        generationConfig: { maxOutputTokens: 4000, responseMimeType: "application/json", ...(withSchema ? { responseSchema: schema } : {}), ...(thinking ? { thinkingConfig: { thinkingBudget: 0 } } : {}) },
      }),
      signal: AbortSignal.timeout(50_000),
    }).catch(() => null);
  // 모델이 설정을 받지 않으면(400) 하나씩 빼고 다시 부른다: 생각 끄기 → 항목 모양 지정
  let res = await call(true, true);
  if (res && res.status === 400) res = await call(false, true);
  if (res && res.status === 400) res = await call(false, false);
  if (!res) return json({ error: "요약 서버에 연결하지 못했습니다" }, 502);
  if (!res.ok) {
    console.error("[summarize] Gemini", res.status); // 본문에 원문이 섞일 수 있어 상태 코드만 남긴다
    return json({ error: res.status === 429 ? "무료 사용량을 넘었습니다. 잠시 뒤 다시 시도하세요." : `요약 서버 오류 (${res.status})` }, 502);
  }
  const out = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[] };
  const cand = out.candidates?.[0];
  const text = (cand?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
  return json({ text, finishReason: cand?.finishReason ?? null });
});
