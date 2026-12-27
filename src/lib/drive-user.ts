import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { createClient } from "./supabase/server";

// 실무자 본인의 구글 계정으로 드라이브에 올리기 (ADR-071).
// 연결: 설정 화면의 "내 구글 드라이브 연결" → 구글 동의(drive 범위) → 리프레시 토큰을 암호화해 user_drive_tokens에 둔다.
// 올리기: 연결한 사람은 본인 계정 권한으로(그 계정이 폴더의 편집자여야 한다), 연결 안 한 사람은 단체 서비스 계정으로(함수) 올린다.
// 읽기(확인 대기·파일 열기)는 계속 서비스 계정이다. 토큰·키는 화면·로그·응답에 내보내지 않는다.

const TOKEN_URL = "https://oauth2.googleapis.com/token";
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive openid email";
const FOLDER = "application/vnd.google-apps.folder";
const INTAKE_ROOT = "01_접수";
const INTAKE_SECTION = "인테이크 원본";
const EXTRA_FOLDER = "추가 서류";

export const oauthConfig = () => {
  const id = process.env.GOOGLE_OAUTH_CLIENT_ID;
  const secret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  return id && secret ? { id, secret } : null;
};

// 암호 키(32바이트, base64) — 없으면 연결 기능이 꺼진다
function key(): Buffer | null {
  const raw = process.env.DRIVE_TOKEN_KEY;
  if (!raw) return null;
  const buf = Buffer.from(raw, "base64");
  return buf.length === 32 ? buf : null;
}
export const driveConnectReady = () => !!oauthConfig() && !!key();

function encrypt(plain: string): string {
  const k = key();
  if (!k) throw new Error("DRIVE_TOKEN_KEY가 없습니다");
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k, iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `${iv.toString("base64")}.${c.getAuthTag().toString("base64")}.${enc.toString("base64")}`;
}

function decrypt(blob: string): string {
  const k = key();
  if (!k) throw new Error("DRIVE_TOKEN_KEY가 없습니다");
  const [iv, tag, enc] = blob.split(".").map((p) => Buffer.from(p, "base64"));
  const d = createDecipheriv("aes-256-gcm", k, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
}

// 이 표가 아직 없다(마이그레이션 전)
const missing = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42P01" || e.code === "PGRST205" || /user_drive_tokens/i.test(e.message ?? ""));

export type DriveLink = { ready: boolean; connected: boolean; email: string | null; tableMissing: boolean };

export async function driveLink(userId: string): Promise<DriveLink> {
  const ready = driveConnectReady();
  const supabase = await createClient();
  const { data, error } = await supabase.from("user_drive_tokens").select("google_email").eq("user_id", userId).maybeSingle();
  if (missing(error)) return { ready, connected: false, email: null, tableMissing: true };
  return { ready, connected: !!data, email: (data?.google_email as string | null) ?? null, tableMissing: false };
}

export async function saveRefreshToken(userId: string, refreshToken: string, email: string | null) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("user_drive_tokens")
    .upsert({ user_id: userId, refresh_token_enc: encrypt(refreshToken), google_email: email, connected_at: new Date().toISOString() });
  if (error) throw new Error(missing(error) ? "내 드라이브 연결 기능이 아직 준비되지 않았습니다 (마이그레이션 필요)" : "연결 정보를 저장하지 못했습니다");
}

export async function disconnectDrive(userId: string) {
  const supabase = await createClient();
  await supabase.from("user_drive_tokens").delete().eq("user_id", userId);
}

// 코드 → 토큰 (연결 콜백에서 한 번)
export async function exchangeCode(code: string, redirectUri: string): Promise<{ refreshToken: string | null; email: string | null }> {
  const cfg = oauthConfig();
  if (!cfg) throw new Error("구글 연결 설정이 없습니다");
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: cfg.id, client_secret: cfg.secret, redirect_uri: redirectUri, grant_type: "authorization_code" }),
  });
  if (!res.ok) throw new Error(`구글 연결 실패 (${res.status})`);
  const data = (await res.json()) as { refresh_token?: string; id_token?: string };
  let email: string | null = null;
  try {
    const payload = JSON.parse(Buffer.from((data.id_token ?? "").split(".")[1] ?? "", "base64url").toString("utf8")) as { email?: string };
    email = payload.email ?? null; // 화면에 "연결됨: 이메일"을 보이는 용도라 서명 검증은 하지 않는다
  } catch {
    // 이메일은 없어도 된다
  }
  return { refreshToken: data.refresh_token ?? null, email };
}

export class DriveLinkError extends Error {
  constructor(
    message: string,
    public expired = false,
  ) {
    super(message);
  }
}

// 본인의 액세스 토큰. 연결하지 않았으면 null (서비스 계정으로 올린다). 구글이 연결을 거절하면(만료·해제) DriveLinkError
export async function userAccessToken(userId: string): Promise<string | null> {
  const cfg = oauthConfig();
  if (!cfg || !key()) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("user_drive_tokens").select("refresh_token_enc").eq("user_id", userId).maybeSingle();
  if (error || !data) return null;
  let refresh: string;
  try {
    refresh = decrypt(data.refresh_token_enc as string);
  } catch {
    throw new DriveLinkError("저장된 연결을 읽지 못했습니다 — 설정에서 내 구글 드라이브를 다시 연결하세요.", true);
  }
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ refresh_token: refresh, client_id: cfg.id, client_secret: cfg.secret, grant_type: "refresh_token" }),
  });
  if (res.status === 400 || res.status === 401) throw new DriveLinkError("내 구글 드라이브 연결이 만료됐습니다 — 설정에서 다시 연결하세요.", true);
  if (!res.ok) throw new DriveLinkError(`구글 연결을 확인하지 못했습니다 (${res.status})`);
  return ((await res.json()) as { access_token: string }).access_token;
}

// ── 본인 권한으로 올리기 ──────────────────────────────────────────────────────────
const folderIdOf = (raw: string) => {
  const v = raw.trim().replace(/^["']|["']$/g, "");
  return v.match(/folders\/([\w-]+)/)?.[1] ?? v.match(/[?&]id=([\w-]+)/)?.[1] ?? v.split(/[?#/]/)[0];
};
const safeName = (v: string, max: number) => v.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim().slice(0, max);
const qEsc = (v: string) => v.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

async function g(token: string, url: string, init: RequestInit = {}, who: string | null = null) {
  const res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` } });
  if (res.status === 401) throw new DriveLinkError("내 구글 드라이브 연결이 만료됐습니다 — 설정에서 다시 연결하세요.", true);
  if (res.status === 403 || res.status === 404) {
    throw new DriveLinkError(`구글 드라이브에 올리지 못했습니다 (${res.status}) — ${who ? `내 구글 계정(${who})이` : "내 구글 계정이"} 이 폴더의 '편집자'인지 확인하세요.`);
  }
  if (!res.ok) throw new DriveLinkError(`구글 드라이브 요청 실패 (${res.status})`);
  return res;
}

async function findFolder(token: string, parent: string, name: string, who: string | null) {
  const q = encodeURIComponent(`name = '${qEsc(name)}' and '${parent}' in parents and mimeType = '${FOLDER}' and trashed = false`);
  const res = await g(token, `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&pageSize=5&supportsAllDrives=true&includeItemsFromAllDrives=true`, {}, who);
  return ((await res.json()) as { files?: { id: string }[] }).files?.[0]?.id ?? null;
}

async function ensureFolder(token: string, parent: string, name: string, who: string | null) {
  const found = await findFolder(token, parent, name, who);
  if (found) return found;
  const res = await g(
    token,
    "https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id",
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }) },
    who,
  );
  return ((await res.json()) as { id: string }).id;
}

// 함수(uploadToCase)와 같은 폴더 규칙: 01_접수가 있으면 01_접수/<접수번호>/(추가 서류|인테이크 원본), 없으면 추가 서류/<접수번호> 또는 연결 폴더 바로 아래(인테이크 원본)
export async function uploadAsUser(
  token: string,
  rootFolder: string,
  caseNo: string,
  file: File,
  section: "extra" | "intake",
  who: string | null,
): Promise<{ id: string; name: string; where: string }> {
  const folder = folderIdOf(rootFolder);
  const caseName = safeName(caseNo, 80);
  const name = safeName(file.name, 200);
  if (!folder || !caseName || !name) throw new DriveLinkError("접수번호나 파일 이름이 올바르지 않습니다");

  const root = await findFolder(token, folder, INTAKE_ROOT, who);
  const sub = section === "intake" ? INTAKE_SECTION : EXTRA_FOLDER;
  let parent: string;
  let where: string;
  if (root) {
    parent = await ensureFolder(token, await ensureFolder(token, root, caseName, who), sub, who);
    where = `${INTAKE_ROOT}/${caseName}/${sub}`;
  } else if (section === "intake") {
    parent = folder;
    where = "연결 폴더";
  } else {
    parent = await ensureFolder(token, await ensureFolder(token, folder, EXTRA_FOLDER, who), caseName, who);
    where = `${EXTRA_FOLDER}/${caseName}`;
  }

  const boundary = `apro${randomBytes(12).toString("hex")}`;
  const head = Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [parent] })}\r\n--${boundary}\r\nContent-Type: ${file.type || "application/octet-stream"}\r\n\r\n`);
  const body = Buffer.concat([head, Buffer.from(await file.arrayBuffer()), Buffer.from(`\r\n--${boundary}--`)]);
  const res = await g(
    token,
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name",
    { method: "POST", headers: { "Content-Type": `multipart/related; boundary=${boundary}` }, body },
    who,
  );
  const out = (await res.json()) as { id: string; name: string };
  return { id: out.id, name: out.name, where };
}
