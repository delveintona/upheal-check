import { Buffer } from "node:buffer";
import { createSign } from "node:crypto";

// 단체의 구글 드라이브 폴더 하나를 그 단체의 서비스 계정으로 읽는다 (ADR-019, 단체별은 ADR-041).
// 읽는 요청은 읽기 전용(drive.readonly) 토큰이다. 서류 올리기(uploadToCase, ADR-069)만 쓰기 범위 토큰을 따로 받는다.
// 폴더 ID는 DB(org_drive_folders, 관리자가 설정 화면에서), 키는 Supabase Edge Function Secrets에만 둔다 —
// 앱(Vercel)·브라우저·저장소에는 없다. 단체마다 서비스 계정을 따로 쓴다: 한 계정을 같이 쓰면 다른 단체의 폴더 ID를
// 아는 것만으로 읽을 수 있다.
//   GOOGLE_SERVICE_ACCOUNT_EMAIL__<CODE>, GOOGLE_PRIVATE_KEY__<CODE>
//     <CODE> = organizations.code를 대문자로, 하이픈은 밑줄로 (apil → APIL, example-b → EXAMPLE_B)
//   이름 없는 예전 키(GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY)는 apil과 guest 단체가 예비로 쓴다(ADR-067).
//   GOOGLE_DRIVE_FOLDER_ID는 apil에만 — 다른 단체는 폴더를 DB(org_drive_folders)에서만 받는다.

// caseNo: 01_접수 아래 사건 폴더 이름(= 접수번호). 연결 폴더 바로 아래 파일은 null.
export type DriveFile = { id: string; name: string; mimeType: string; modifiedTime: string | null; caseNo: string | null };

const GOOGLE_DOC = "application/vnd.google-apps.document";
const GOOGLE_SHEET = "application/vnd.google-apps.spreadsheet";
const FOLDER = "application/vnd.google-apps.folder";

// 드라이브 폴더 구조 (ADR-024)
//   <연결 폴더 = Upheal>/01_접수/<접수번호>/인테이크 원본/(하위 폴더 한 단계까지)   ← 확인 대기가 읽는 곳
//                                          /보완 서류 · 의견서·결정문 · COI·참고자료  (읽지 않음)
//   <연결 폴더>/02_COI/<국가코드>/ , 시트(인테이크_목록 · 연결_문서 · 담당자)  (읽지 않음)
// 01_접수가 없으면 예전처럼 연결 폴더 바로 아래 파일을 읽는다(있으면 바로 아래 파일은 읽지 않는다).
const INTAKE_ROOT = "01_접수";
const INTAKE_SECTION = "인테이크 원본";
const same = (a: string, b: string) => a.normalize("NFC").trim() === b; // 맥에서 올린 이름(NFD)도 같게 본다

// 한 단체의 드라이브 연결. keyName·rawKey는 키를 읽지 못했을 때 어느 Secret인지·어떤 모양인지 알리는 데만 쓴다.
// wholeFolder: 사건 폴더 구조(01_접수) 없이 연결 폴더 아래 모든 하위 폴더의 파일을 읽고, 형식으로 거르지 않는다 (게스트, ADR-067).
export type DriveConfig = { email: string; key: string; folderId: string; keyName: string; rawKey: string; wholeFolder: boolean };

// 예전부터 쓰던 이름 없는 폴더(GOOGLE_DRIVE_FOLDER_ID)는 이 단체에만 예비로 쓴다 (ADR-041)
const LEGACY_ORG_CODE = "apil";
// 이름 없는 키 한 쌍(어필이 쓰던 서비스 계정)을 같이 쓰는 단체 (ADR-067). 같은 계정을 쓰면 폴더 ID를 바꿀 수 있는 사람이
// 다른 단체의 폴더도 읽을 수 있으므로, 폴더를 바꿀 관리자가 없는 게스트 단체만 더한다. 게스트에 관리자를 두면 다시 검토한다.
const SHARED_KEY_ORG_CODES = new Set([LEGACY_ORG_CODE, "guest"]);
// 연결 폴더와 그 아래 모든 하위 폴더의 파일을 형식 상관없이 보여 주는 단체 (ADR-067). 다른 단체는 ADR-024·042 그대로.
const WHOLE_FOLDER_ORG_CODES = new Set(["guest"]);
const WHOLE_FOLDER_DEPTH = 5; // 하위 폴더 몇 단계까지 — read·download의 연결 폴더 안 확인(underRoot)과 같은 깊이
const WHOLE_FOLDER_MAX = 300; // 훑을 폴더 수 한도 — 폴더가 지나치게 많으면 여기서 멈춘다

const unquote = (v: string | undefined) => v?.trim().replace(/^["']|["']$/g, "") ?? "";

// 단체 코드 → Secret 이름 뒤에 붙는 말. 코드는 DB check(^[a-z0-9-]{2,20}$)를 통과한 값이지만 한 번 더 본다.
export function secretSuffix(orgCode: string): string | null {
  return /^[a-z0-9-]{2,20}$/.test(orgCode) ? orgCode.toUpperCase().replace(/-/g, "_") : null;
}

// 이 단체가 쓰는 Secret 이름 — 연결이 안 될 때 로그에 무엇을 찾았는지 남기는 데 쓴다 (이름만)
export function driveSecretNames(orgCode: string): string[] {
  const suffix = secretSuffix(orgCode);
  if (!suffix) return [];
  const names = [`GOOGLE_SERVICE_ACCOUNT_EMAIL__${suffix}`, `GOOGLE_PRIVATE_KEY__${suffix}`];
  if (SHARED_KEY_ORG_CODES.has(orgCode)) names.push("GOOGLE_SERVICE_ACCOUNT_EMAIL", "GOOGLE_PRIVATE_KEY");
  if (orgCode === LEGACY_ORG_CODE) names.push("GOOGLE_DRIVE_FOLDER_ID");
  return names;
}

// 호출자 단체의 드라이브 연결을 만든다. 폴더나 키 가운데 하나라도 없으면 null → "연결되지 않음".
// folderId: org_drive_folders에서 호출자 토큰으로 읽은 값(RLS가 자기 단체 것만 준다). 다른 단체의 키·폴더는 여기서 쓰이지 않는다.
export function driveConfigFor(orgCode: string, folderId: string | null): DriveConfig | null {
  const suffix = secretSuffix(orgCode);
  if (!suffix) return null;
  const legacy = orgCode === LEGACY_ORG_CODE;

  // 이메일과 키는 한 쌍으로 — 단체 이름이 붙은 쌍이 다 있으면 그것을, 아니면 apil·guest만 이름 없는 쌍을 쓴다
  const pairs = [
    { email: `GOOGLE_SERVICE_ACCOUNT_EMAIL__${suffix}`, key: `GOOGLE_PRIVATE_KEY__${suffix}` },
    ...(SHARED_KEY_ORG_CODES.has(orgCode) ? [{ email: "GOOGLE_SERVICE_ACCOUNT_EMAIL", key: "GOOGLE_PRIVATE_KEY" }] : []),
  ];
  const pair = pairs
    .map((p) => ({ email: unquote(Deno.env.get(p.email)), rawKey: Deno.env.get(p.key) ?? "", keyName: p.key }))
    .find((p) => p.email && p.rawKey.trim());
  if (!pair) return null;

  const folder = folderIdOf(folderId ?? "") || (legacy ? folderIdOf(Deno.env.get("GOOGLE_DRIVE_FOLDER_ID") ?? "") : "");
  if (!folder) return null;

  return {
    email: pair.email,
    key: normalizePem(pair.rawKey),
    folderId: folder,
    keyName: pair.keyName,
    rawKey: pair.rawKey,
    wholeFolder: WHOLE_FOLDER_ORG_CODES.has(orgCode),
  };
}

// 폴더 주소 전체(…/folders/<ID>?usp=sharing)를 넣어도 ID만 쓴다.
function folderIdOf(raw: string) {
  const v = raw.trim().replace(/^["']|["']$/g, "");
  return v.match(/folders\/([\w-]+)/)?.[1] ?? v.match(/[?&]id=([\w-]+)/)?.[1] ?? v.split(/[?#/]/)[0];
}

// Secrets 칸은 한 줄이라 붙여 넣는 방식마다 키 모양이 달라진다 — 따옴표, "\n" 글자, 줄바꿈이 공백으로 바뀐 것,
// JSON 파일 내용 전체. 어떤 모양이든 BEGIN~END 사이 본문만 꺼내 표준 PEM(64자 줄)으로 다시 맞춘다.
export function normalizePem(raw: string): string {
  let v = raw.trim();
  if (v.startsWith("{")) {
    try {
      v = String((JSON.parse(v) as { private_key?: unknown }).private_key ?? v);
    } catch {
      // JSON이 아니면 그대로
    }
  }
  // 머리줄(대시가 빠졌어도)·"\n"(역슬래시가 겹쳐도)을 걷어 내고 base64 글자만 남긴다
  const label = /BEGIN RSA PRIVATE KEY/.test(v) ? "RSA PRIVATE KEY" : "PRIVATE KEY";
  const body = v
    .replace(/-*\s*(?:BEGIN|END) (?:RSA )?PRIVATE KEY\s*-*/g, "")
    .replace(/\\+[nr]/g, "")
    .replace(/[^A-Za-z0-9+/=]/g, "");
  if (body.length < 100) return v;
  return `-----BEGIN ${label}-----\n${body.match(/.{1,64}/g)!.join("\n")}\n-----END ${label}-----\n`;
}

// 키를 읽지 못했을 때 원인을 알 수 있게 모양만 알려 준다 — 키 내용은 절대 내보내지 않는다.
function describeKey(raw: string) {
  const v = raw.trim();
  return [
    `${v.length}자`,
    v.startsWith("{") ? "JSON 모양" : null,
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(v) ? "BEGIN 줄 있음" : "BEGIN 줄 없음",
    /-----END [A-Z ]*PRIVATE KEY-----/.test(v) ? "END 줄 있음" : "END 줄 없음",
    /PRIVATE KEY/.test(v) ? "PRIVATE KEY 글자 있음" : "PRIVATE KEY 글자 없음",
    `역슬래시 ${(v.match(/\\/g) ?? []).length}개`,
    `대시 ${(v.match(/-/g) ?? []).length}개`,
  ]
    .filter(Boolean)
    .join(", ");
}

// 접근 토큰은 서비스 계정마다 따로 둔다 — 함수 인스턴스가 여러 단체의 요청을 번갈아 받아도 다른 단체의 토큰을 쓰지 않게.
const cachedTokens = new Map<string, { token: string; expiresAt: number }>();

// 서비스 계정 JWT로 접근 토큰을 받는다 (라이브러리 없이 node:crypto 서명).
// scope: 읽기만(기본) 또는 쓰기 — 올리기(uploadToCase)만 쓰기 범위를 쓰고, 읽는 요청은 늘 읽기 전용 토큰이다 (ADR-069)
const READ_SCOPE = "https://www.googleapis.com/auth/drive.readonly";
const WRITE_SCOPE = "https://www.googleapis.com/auth/drive";
async function accessToken(c: DriveConfig, scope: string = READ_SCOPE) {
  const cacheKey = `${c.email}|${scope}`;
  const cached = cachedTokens.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;

  const now = Math.floor(Date.now() / 1000);
  const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: c.email,
    scope,
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })}`;
  let signature: string;
  try {
    signature = createSign("RSA-SHA256").update(unsigned).sign(c.key, "base64url");
  } catch {
    throw new Error(
      `${c.keyName}를 읽지 못했습니다 (${describeKey(c.rawKey)}). JSON 키 파일의 private_key 값을 BEGIN부터 END까지 넣어 주세요`,
    );
  }

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${signature}`,
    }),
  });
  if (!res.ok) throw new Error(`구글 인증 실패 (${res.status})`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cachedTokens.set(cacheKey, { token: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 });
  return data.access_token;
}

async function drive(c: DriveConfig, path: string) {
  const res = await fetch(`https://www.googleapis.com/drive/v3/${path}`, {
    headers: { Authorization: `Bearer ${await accessToken(c)}` },
  });
  if (res.status === 404) {
    // 폴더 ID·서비스 계정 이메일은 비밀이 아니다 — 무엇과 비교해야 하는지 보이게 함께 알려 준다 (호출자 자기 단체의 값이다)
    throw new Error(
      `구글 드라이브 폴더·파일을 찾지 못했습니다 (404) — 사용 중인 폴더 ID "${c.folderId}", 서비스 계정 "${c.email}". 이 폴더를 이 계정에 공유했는지 확인하세요`,
    );
  }
  if (res.status === 403) {
    throw new Error("구글 드라이브 접근이 거부되었습니다 (403) — Google Drive API를 켰는지, 폴더를 서비스 계정에 공유했는지 확인하세요");
  }
  if (!res.ok) throw new Error(`구글 드라이브 요청 실패 (${res.status})`);
  return res;
}

type Item = { id: string; name: string; mimeType: string; modifiedTime: string | null; parents?: string[] };

// 여러 폴더의 바로 아래 항목을 한 번에 (폴더 이름은 질의에 넣지 않고 받아서 거른다)
async function children(c: DriveConfig, parentIds: string[], kind: "folders" | "files" | "all"): Promise<Item[]> {
  if (parentIds.length === 0) return [];
  const inParents = parentIds.map((id) => `'${id}' in parents`).join(" or ");
  const typeFilter = kind === "folders" ? ` and mimeType = '${FOLDER}'` : kind === "files" ? ` and mimeType != '${FOLDER}'` : "";
  const q = encodeURIComponent(`(${inParents}) and trashed = false${typeFilter}`);
  const fields = encodeURIComponent("nextPageToken, files(id,name,mimeType,modifiedTime,parents)");
  const out: Item[] = [];
  let page = "";
  do {
    const res = await drive(
      c,
      `files?q=${q}&fields=${fields}&pageSize=1000&supportsAllDrives=true&includeItemsFromAllDrives=true${page ? `&pageToken=${page}` : ""}`,
    );
    const data = (await res.json()) as { files: Item[]; nextPageToken?: string };
    out.push(...data.files);
    page = data.nextPageToken ?? "";
  } while (page);
  return out;
}

export async function listDriveFiles(c: DriveConfig): Promise<DriveFile[]> {
  const top = await children(c, [c.folderId], "all");
  const loose: DriveFile[] = top
    .filter((f) => f.mimeType !== FOLDER)
    .map((f) => ({ id: f.id, name: f.name, mimeType: f.mimeType, modifiedTime: f.modifiedTime, caseNo: null }));

  const intakeRoot = top.find((f) => f.mimeType === FOLDER && same(f.name, INTAKE_ROOT));
  let inCases: DriveFile[] = [];
  if (intakeRoot) {
    const cases = await children(c, [intakeRoot.id], "folders");
    const sections = (await children(c, cases.map((f) => f.id), "folders")).filter((f) => same(f.name, INTAKE_SECTION));
    // 폴더 ID → 사건 폴더 이름. "인테이크 원본" 안에 폴더를 하나 더 두어도(예: 신청인 이름 폴더) 같은 사건으로 본다.
    const caseOf = new Map<string, string | null>(
      sections.map((sec) => [sec.id, cases.find((f) => sec.parents?.includes(f.id))?.name ?? null]),
    );
    const level1 = await children(c, sections.map((sec) => sec.id), "all");
    const subfolders = level1.filter((f) => f.mimeType === FOLDER);
    for (const sub of subfolders) caseOf.set(sub.id, sub.parents?.map((pid) => caseOf.get(pid)).find((n) => !!n) ?? null);
    const level2 = await children(c, subfolders.map((f) => f.id), "files");
    inCases = [...level1.filter((f) => f.mimeType !== FOLDER), ...level2].map((f) => ({
      id: f.id,
      name: f.name,
      mimeType: f.mimeType,
      modifiedTime: f.modifiedTime,
      caseNo: f.parents?.map((pid) => caseOf.get(pid)).find((n) => !!n)?.normalize("NFC") ?? null,
    }));
  }
  // 사건 폴더 구조가 없고 이 단체가 폴더 전체를 보면: 하위 폴더를 단계마다 훑어 모든 파일을 모은다. 파일 하나 = 한 건(caseNo 없음).
  const nested: DriveFile[] = [];
  let walkedFolders = 0;
  if (!intakeRoot && c.wholeFolder) {
    let level = top.filter((f) => f.mimeType === FOLDER).map((f) => f.id);
    for (let depth = 1; depth <= WHOLE_FOLDER_DEPTH && level.length && walkedFolders < WHOLE_FOLDER_MAX; depth++) {
      level = level.slice(0, WHOLE_FOLDER_MAX - walkedFolders);
      walkedFolders += level.length;
      const items = await children(c, level, "all");
      nested.push(
        ...items
          .filter((f) => f.mimeType !== FOLDER)
          .map((f) => ({ id: f.id, name: f.name, mimeType: f.mimeType, modifiedTime: f.modifiedTime, caseNo: null })),
      );
      level = items.filter((f) => f.mimeType === FOLDER).map((f) => f.id);
    }
  }

  // 목록이 비어 보일 때 원인을 알 수 있게 모양만 남긴다 — 파일·폴더 이름은 남기지 않는다(인테이크 정보일 수 있다)
  const picked = intakeRoot ? inCases : [...loose, ...nested];
  const exts = new Map<string, number>();
  for (const f of picked) {
    const ext = f.mimeType.startsWith("application/vnd.google-apps.") ? f.mimeType.split(".").pop()! : (f.name.match(/\.([A-Za-z0-9]{1,5})$/)?.[1] ?? "확장자 없음").toLowerCase();
    exts.set(ext, (exts.get(ext) ?? 0) + 1);
  }
  console.log(
    `드라이브 목록: 연결 폴더 바로 아래 파일 ${loose.length}개·폴더 ${top.length - loose.length}개, ` +
      `01_접수 ${intakeRoot ? "있음 — 그 아래 사건 폴더의 '인테이크 원본'만 읽음" : c.wholeFolder ? `없음 — 하위 폴더 ${walkedFolders}개까지 모두 읽음` : "없음 — 바로 아래 파일만 읽음"}, ` +
      `읽은 파일 ${picked.length}개 (${[...exts].map(([k, n]) => `${k} ${n}`).join(", ") || "없음"})`,
  );
  // 사건 폴더 구조가 있으면 연결 폴더 바로 아래 파일(안내·시트 등)은 인테이크로 보지 않는다
  return picked.sort((a, b) => (b.modifiedTime ?? "").localeCompare(a.modifiedTime ?? ""));
}

// 연결 폴더 안(최대 5단계 아래)의 파일인지 위로 거슬러 확인한다
async function underRoot(c: DriveConfig, parents: string[] | undefined, depth = 5): Promise<boolean> {
  if (!parents?.length) return false;
  if (parents.includes(c.folderId)) return true;
  if (depth === 0) return false;
  for (const pid of parents) {
    const meta = (await (await drive(c, `files/${pid}?fields=parents&supportsAllDrives=true`)).json()) as { parents?: string[] };
    if (await underRoot(c, meta.parents, depth - 1)) return true;
  }
  return false;
}

// 파일 정보를 읽고, 이 단체가 연결한 폴더 안의 파일인지 확인한다 (read·download 공통)
async function checkedMeta(c: DriveConfig, id: string): Promise<Item & { size?: string }> {
  if (!/^[\w-]+$/.test(id)) throw new Error("잘못된 파일 ID입니다");
  const meta = (await (
    await drive(c, `files/${id}?fields=id,name,mimeType,parents,size&supportsAllDrives=true`)
  ).json()) as Item & { size?: string };
  if (!(await underRoot(c, meta.parents))) throw new Error("연결한 폴더의 파일이 아닙니다");
  return meta;
}

// 연결한 폴더 안의 파일만 받는다. 구글 문서는 txt, 시트는 csv로 내려받아 이름도 그에 맞춘다.
export async function downloadDriveFile(c: DriveConfig, id: string): Promise<{ name: string; mimeType: string; bytes: Uint8Array }> {
  const meta = await checkedMeta(c, id);

  if (meta.mimeType === GOOGLE_DOC || meta.mimeType === GOOGLE_SHEET) {
    const isDoc = meta.mimeType === GOOGLE_DOC;
    const mime = isDoc ? "text/plain" : "text/csv";
    const res = await drive(c, `files/${id}/export?mimeType=${encodeURIComponent(mime)}`);
    return { name: `${meta.name}.${isDoc ? "txt" : "csv"}`, mimeType: mime, bytes: new Uint8Array(await res.arrayBuffer()) };
  }
  const res = await drive(c, `files/${id}?alt=media&supportsAllDrives=true`);
  return { name: meta.name, mimeType: meta.mimeType, bytes: new Uint8Array(await res.arrayBuffer()) };
}

// 파일 그대로를 흘려 보낸다 — 브라우저 글자 인식(OCR)용 (ADR-032). 함수 메모리에 다 담지 않는다.
// 구글 문서·시트·바로가기는 파일이 아니라서 받지 않는다(글자는 read로 꺼낸다). maxBytes보다 크면 받지 않는다.
export async function streamDriveFile(
  c: DriveConfig,
  id: string,
  maxBytes: number,
): Promise<{ name: string; mimeType: string; size: number; body: ReadableStream<Uint8Array> }> {
  const meta = await checkedMeta(c, id);
  if (meta.mimeType.startsWith("application/vnd.google-apps.")) throw new Error("구글 문서·시트는 내려받지 않습니다");
  const size = Number(meta.size);
  if (!Number.isFinite(size)) throw new Error("파일 크기를 알 수 없습니다");
  if (size > maxBytes) throw new Error(`${Math.round(maxBytes / 1024 / 1024)}MB보다 큰 파일은 내려받지 않습니다`);
  const res = await drive(c, `files/${id}?alt=media&supportsAllDrives=true`);
  if (!res.body) throw new Error("파일 내용을 받지 못했습니다");
  return { name: meta.name, mimeType: meta.mimeType || "application/octet-stream", size, body: res.body };
}

// ── 올리기 (ADR-069) ─────────────────────────────────────────────────────────────
// 실무자가 사이트에서 서류를 올리면 연결 폴더 안의 사건 폴더로 넣는다. 서비스 계정이 그 폴더의 "편집자"여야 한다.
//   01_접수가 있으면  <연결 폴더>/01_접수/<접수번호>/추가 서류/<파일>   (확인 대기는 '인테이크 원본'만 읽으므로 새 건으로 잡히지 않는다)
//   없으면            <연결 폴더>/추가 서류/<접수번호>/<파일>            (01_접수를 새로 만들지 않는다 — 만들면 읽는 방식이 바뀐다)
// 읽기 요청은 계속 읽기 전용 토큰이다. 쓰기 범위 토큰은 여기서만 쓴다.
const EXTRA_FOLDER = "추가 서류";

// 이름이 폴더 질의·경로를 깨지 않게 다듬는다
const safeName = (v: string, max: number) => v.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim().slice(0, max);
const qEsc = (v: string) => v.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

async function authed(c: DriveConfig, url: string, init: RequestInit = {}) {
  const res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${await accessToken(c, WRITE_SCOPE)}` } });
  if (res.status === 403 || res.status === 404) {
    throw new Error(
      `구글 드라이브에 올리지 못했습니다 (${res.status}) — 서비스 계정 "${c.email}"을 이 폴더의 '편집자'로 공유했는지, Google Drive API를 켰는지 확인하세요`,
    );
  }
  if (!res.ok) throw new Error(`구글 드라이브 요청 실패 (${res.status})`);
  return res;
}

async function findFolder(c: DriveConfig, parent: string, name: string): Promise<string | null> {
  const q = encodeURIComponent(`name = '${qEsc(name)}' and '${parent}' in parents and mimeType = '${FOLDER}' and trashed = false`);
  const res = await authed(c, `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${encodeURIComponent("files(id,name)")}&pageSize=5&supportsAllDrives=true&includeItemsFromAllDrives=true`);
  const data = (await res.json()) as { files?: { id: string }[] };
  return data.files?.[0]?.id ?? null;
}

async function ensureFolder(c: DriveConfig, parent: string, name: string): Promise<string> {
  const found = await findFolder(c, parent, name);
  if (found) return found;
  const res = await authed(c, "https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }),
  });
  return ((await res.json()) as { id: string }).id;
}

export async function uploadToCase(
  c: DriveConfig,
  caseNo: string,
  fileName: string,
  mimeType: string,
  bytes: Uint8Array,
  section: "extra" | "intake" = "extra",
): Promise<{ id: string; name: string; where: string }> {
  const caseName = safeName(caseNo, 80);
  const name = safeName(fileName, 200);
  if (!caseName || !name) throw new Error("접수번호나 파일 이름이 올바르지 않습니다");

  const root = await findFolder(c, c.folderId, INTAKE_ROOT);
  let where: string;
  let parent: string;
  // section=intake: 접수한 사건 자체(응답 글·첨부)를 '인테이크 원본'에 둔다 — 가져온 사건과 같은 자리 (ADR-070)
  const sub = section === "intake" ? INTAKE_SECTION : EXTRA_FOLDER;
  if (root) {
    parent = await ensureFolder(c, await ensureFolder(c, root, caseName), sub);
    where = `${INTAKE_ROOT}/${caseName}/${sub}`;
  } else if (section === "intake") {
    parent = c.folderId; // 사건 폴더 구조가 없는 단체는 연결 폴더 바로 아래 (확인 대기가 읽는 곳)
    where = "연결 폴더";
  } else {
    parent = await ensureFolder(c, await ensureFolder(c, c.folderId, EXTRA_FOLDER), caseName);
    where = `${EXTRA_FOLDER}/${caseName}`;
  }

  // 한 번에 올리는 multipart (파일이 4MB 이하라 이어올리기는 쓰지 않는다)
  const boundary = `apro${crypto.randomUUID().replace(/-/g, "")}`;
  const meta = JSON.stringify({ name, parents: [parent] });
  const enc = new TextEncoder();
  const head = enc.encode(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${mimeType || "application/octet-stream"}\r\n\r\n`);
  const tail = enc.encode(`\r\n--${boundary}--`);
  const body = new Uint8Array(head.length + bytes.length + tail.length);
  body.set(head, 0);
  body.set(bytes, head.length);
  body.set(tail, head.length + bytes.length);
  const res = await authed(c, "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name", {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body,
  });
  const out = (await res.json()) as { id: string; name: string };
  return { id: out.id, name: out.name, where };
}
