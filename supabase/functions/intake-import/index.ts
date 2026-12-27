// Supabase Edge Function: intake-import — 인테이크 파일 읽기 (ADR-019)
// 파일 올리기·구글 드라이브 폴더에서 글자를 꺼내 돌려준다. 저장·분류는 하지 않는다(분류는 앱, 저장은 실무자 확인 후).
// 호출자는 로그인한 staff여야 한다 — 호출자 토큰으로 profiles를 조회해 RLS 그대로 확인한다. service_role은 쓰지 않는다.
// 드라이브는 호출자의 단체 것만 쓴다 (ADR-041): 호출자 토큰으로 profiles.org_id → organizations.code,
// org_drive_folders.folder_id를 읽고(RLS가 자기 단체 것만 준다), 그 단체의 서비스 계정 키만 쓴다.
// 폴더나 키가 없는 단체는 "연결되지 않음" — 다른 단체의 폴더·키로 넘어가지 않는다.
//
// 요청 (POST, Authorization: Bearer <사용자 토큰>)
//   multipart  files=<파일 여러 개>             → 올린 파일 읽기
//   JSON       { "action": "list" }               → 드라이브 폴더 파일 목록
//   JSON       { "action": "read", "driveIds": [] } → 드라이브 파일 읽기
//   JSON       { "action": "download", "driveId": "…" } → 드라이브 파일 그대로 (브라우저 글자 인식용, ADR-032)
// 응답
//   list: { configured: false } | { configured: true, files: DriveFile[], allFormats: boolean }  (allFormats: 형식으로 거르지 않는 단체, ADR-067)
//   read: { texts: { source, text }[], errors: { source, error }[] }
//   download: 파일 바이트 (Content-Type = 드라이브 파일 형식). 실패하면 { error }
//
// download는 앱 서버(Vercel)를 거치지 않고 실무자 브라우저가 로그인 세션으로 직접 부른다(Vercel 응답 한도 약 4.5MB).
// 그래서 CORS를 받는다. ALLOWED_ORIGINS(쉼표로 여러 개, 예: https://apro.example.org,http://localhost:3000)를 넣으면
// 그 주소만, 없으면 모든 주소를 허용한다 — 어느 쪽이든 staff 토큰이 없으면 거절한다.
//
// 배포 (이 함수를 쓸 Supabase 프로젝트 관리자가, 저장소 루트에서 Supabase CLI로):
//   supabase link --project-ref <배포할 프로젝트 ref>
//   supabase secrets set GOOGLE_SERVICE_ACCOUNT_EMAIL__<CODE>=… GOOGLE_PRIVATE_KEY__<CODE>="<JSON 키의 private_key>"
//   supabase functions deploy intake-import
// <CODE>는 단체 코드(organizations.code)를 대문자로, 하이픈은 밑줄로 바꾼 것 — apil → APIL, example-b → EXAMPLE_B.
// 단체마다 서비스 계정을 따로 만들고, 그 단체의 드라이브 폴더를 그 계정에만 공유한다.
// 폴더 ID는 Secrets가 아니라 설정 화면에서 단체 관리자가 넣는다(DB org_drive_folders).
// 예전의 이름 없는 키(GOOGLE_SERVICE_ACCOUNT_EMAIL·GOOGLE_PRIVATE_KEY)와 GOOGLE_DRIVE_FOLDER_ID는 apil 단체에만 예비로 쓴다.
// SUPABASE_URL·SUPABASE_ANON_KEY는 배포된 프로젝트가 자동으로 넣어 준다 — 코드에 프로젝트 주소·키를 적지 않는다.
// 구글 키가 없어도 배포는 된다(드라이브만 "연결되지 않음", 파일 올리기는 동작).
// 이 판을 배포하기 전에는 다른 단체 실무자를 승인하지 않는다 — 예전 판은 실무자면 누구에게나 한 폴더의 목록을 준다.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { downloadDriveFile, driveConfigFor, driveSecretNames, listDriveFiles, streamDriveFile, uploadToCase, type DriveConfig } from "./drive.ts";
import { extractText } from "./extract.ts";

const MAX_BYTES = 4 * 1024 * 1024;
const MAX_DOWNLOAD_BYTES = 30 * 1024 * 1024; // 글자 인식용 내려받기 한도 (스캔본 수십 쪽)

type Source = { name: string; mimeType: string; bytes: Uint8Array };
type ReadResult = { texts: { source: string; text: string; row?: { h: string; v: string }[] }[]; errors: { source: string; error: string }[] };

// 브라우저가 직접 부를 수 있게 모든 응답에 CORS 머리를 붙인다
function corsFor(req: Request): Record<string, string> {
  const allowed = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((v) => v.trim().replace(/\/$/, ""))
    .filter(Boolean);
  const origin = req.headers.get("Origin") ?? "";
  const allow = allowed.length === 0 ? "*" : allowed.includes(origin) ? origin : "";
  if (!allow) return {};
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    ...(allow === "*" ? {} : { Vary: "Origin" }),
  };
}

Deno.serve(async (req) => {
  const cors = corsFor(req);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const res = await handle(req);
  for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
  return res;
});

async function handle(req: Request): Promise<Response> {
  if (req.method !== "POST") return json({ error: "POST만 받습니다" }, 405);

  const caller = await checkStaff(req);
  if (caller instanceof Response) return caller;

  try {
    if (req.headers.get("content-type")?.includes("multipart/form-data")) {
      const form = await req.formData();
      // 사이트에서 올린 서류를 드라이브 사건 폴더로 (ADR-069) — 글자 읽기가 아니라 올리기다
      if (form.get("action") === "upload") {
        const drive = await driveFor(caller);
        if (!drive) return json({ error: "구글 드라이브가 연결되지 않았습니다" }, 400);
        const caseNo = form.get("caseNo");
        const file = form.get("file");
        if (typeof caseNo !== "string" || caseNo.trim() === "" || !file || typeof file === "string") return json({ error: "접수번호와 파일이 필요합니다" }, 400);
        if (file.size > MAX_BYTES) return json({ error: "4MB보다 큰 파일은 올릴 수 없습니다" }, 400);
        const saved = await uploadToCase(drive, caseNo, file.name, file.type, new Uint8Array(await file.arrayBuffer()), form.get("section") === "intake" ? "intake" : "extra");
        return json({ ok: true, ...saved });
      }
      const result: ReadResult = { texts: [], errors: [] };
      const files: Source[] = [];
      for (const f of form.getAll("files")) {
        if (typeof f === "string") continue;
        if (f.size > MAX_BYTES) result.errors.push({ source: f.name, error: "4MB보다 큰 파일은 올릴 수 없습니다" });
        else files.push({ name: f.name, mimeType: f.type, bytes: new Uint8Array(await f.arrayBuffer()) });
      }
      return json(await readAll(files, result));
    }

    const body = (await req.json().catch(() => null)) as { action?: string; driveIds?: unknown; driveId?: unknown } | null;
    // 드라이브 요청은 호출자 단체의 폴더·키로만 (ADR-041)
    const isDriveAction = body?.action === "list" || body?.action === "read" || body?.action === "download";
    const drive = isDriveAction ? await driveFor(caller) : null;
    if (body?.action === "list") {
      if (!drive) return json({ configured: false });
      return json({ configured: true, files: await listDriveFiles(drive), allFormats: drive.wholeFolder });
    }
    if (body?.action === "read") {
      if (!drive) return json({ error: "구글 드라이브가 연결되지 않았습니다" }, 400);
      const ids = Array.isArray(body.driveIds) ? body.driveIds.filter((v): v is string => typeof v === "string") : [];
      const result: ReadResult = { texts: [], errors: [] };
      const files: Source[] = [];
      for (const id of ids) {
        try {
          files.push(await downloadDriveFile(drive, id));
        } catch (e) {
          result.errors.push({ source: id, error: (e as Error).message });
        }
      }
      return json(await readAll(files, result));
    }
    if (body?.action === "download") {
      // 글자 인식은 실무자 브라우저에서만 한다 — 여기서는 연결 폴더 안의 파일을 그대로 넘기기만 한다 (ADR-032)
      if (!drive) return json({ error: "구글 드라이브가 연결되지 않았습니다" }, 400);
      if (typeof body.driveId !== "string") return json({ error: "파일 ID가 없습니다" }, 400);
      let file: Awaited<ReturnType<typeof streamDriveFile>>;
      try {
        file = await streamDriveFile(drive, body.driveId, MAX_DOWNLOAD_BYTES);
      } catch (e) {
        return json({ error: (e as Error).message }, 400);
      }
      return new Response(file.body, {
        headers: {
          "Content-Type": file.mimeType,
          "Content-Length": String(file.size),
          "Cache-Control": "no-store", // 인테이크 파일 — 브라우저·중간 저장소에 남기지 않는다
        },
      });
    }
    return json({ error: "알 수 없는 요청입니다" }, 400);
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
}

async function readAll(files: Source[], result: ReadResult) {
  for (const f of files) {
    const extracted = await extractText(f.name, f.bytes, f.mimeType);
    if (!extracted.ok) result.errors.push({ source: f.name, error: extracted.error });
    else for (const t of extracted.texts) result.texts.push({ source: t.label, text: t.text, row: t.row });
  }
  return result;
}

type Caller = { supabase: SupabaseClient; orgId: string | null };

// 호출자 단체의 드라이브 연결 — 단체 코드와 폴더를 호출자 토큰으로 읽는다(RLS 그대로).
// org_drive_folders는 자기 단체 행만 읽히므로 다른 단체의 폴더 ID는 여기 들어올 수 없다.
async function driveFor({ supabase, orgId }: Caller): Promise<DriveConfig | null> {
  if (!orgId) return null;
  const [{ data: org }, { data: folder }] = await Promise.all([
    supabase.from("organizations").select("code").eq("id", orgId).maybeSingle(),
    supabase.from("org_drive_folders").select("folder_id").eq("org_id", orgId).maybeSingle(),
  ]);
  if (typeof org?.code !== "string") {
    console.warn(`드라이브 연결 안 됨: 단체 코드를 읽지 못함 (org ${orgId})`);
    return null;
  }
  const config = driveConfigFor(org.code, typeof folder?.folder_id === "string" ? folder.folder_id : null);
  if (!config) {
    // 왜 연결되지 않았는지 함수 로그에만 남긴다 — Secret은 이름과 있음·없음만, 값은 절대 남기지 않는다
    const googleNames = Object.keys(Deno.env.toObject()).filter((k) => k.startsWith("GOOGLE_")).sort();
    console.warn(
      `드라이브 연결 안 됨: 단체 ${org.code}, 폴더 ${typeof folder?.folder_id === "string" ? "있음" : "없음"}, ` +
        `찾는 Secret ${driveSecretNames(org.code).join(" · ")}, 등록된 GOOGLE_ Secret 이름 ${googleNames.join(" · ") || "없음"}`,
    );
  }
  return config;
}

async function checkStaff(req: Request): Promise<Response | Caller> {
  const authorization = req.headers.get("Authorization");
  if (!authorization) return json({ error: "로그인이 필요합니다" }, 401);

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const { data } = await supabase.auth.getUser(authorization.replace(/^Bearer\s+/i, ""));
  if (!data.user) return json({ error: "로그인이 필요합니다" }, 401);

  // 승인 대기·거절 계정은 staff가 아니라 여기서 막힌다 (ADR-041)
  const { data: profile } = await supabase.from("profiles").select("role, org_id").eq("id", data.user.id).maybeSingle();
  if (profile?.role !== "staff") return json({ error: "권한이 없습니다" }, 403);
  return { supabase, orgId: typeof profile.org_id === "string" ? profile.org_id : null };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
