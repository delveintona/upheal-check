// 아프로 서비스 워커 (PWA, ADR-031).
// 기기에는 "앱 틀"만 둔다: 빌드된 정적 파일(/_next/static)·아이콘·오프라인 안내.
// 화면(HTML)·/api·Supabase 요청은 저장하지 않는다 — 사건 데이터는 기기에 남기지 않는다.
// 저장한 파일은 7일이 지나거나 새 버전이 나오면 지운다. 로그아웃하면 모두 지운다.

const VERSION = "apro-v1";
const CACHE = `${VERSION}-shell`;
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/icons/icon-192.png", "/icons/icon-512.png"];
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const STAMP = "x-apro-cached-at"; // 저장한 시각 (자동 만료용)

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(expire)
      .then(() => self.clients.claim()),
  );
});

// 7일 지난 정적 파일 지우기 — 다음에 필요할 때 다시 받는다. 설치 때 받은 오프라인 안내·아이콘(PRECACHE)은 시각 표시가 없어 남는다.
async function expire() {
  const cache = await caches.open(CACHE);
  const now = Date.now();
  for (const req of await cache.keys()) {
    const res = await cache.match(req);
    const at = Number(res?.headers.get(STAMP) || 0);
    if (at && now - at > MAX_AGE_MS) await cache.delete(req);
  }
}

async function stamped(res) {
  const headers = new Headers(res.headers);
  headers.set(STAMP, String(Date.now()));
  const body = await res.blob();
  return new Response(body, { status: res.status, statusText: res.statusText, headers });
}

// 저장해도 되는 것: 같은 사이트의 빌드 정적 파일과 아이콘·첫 화면 그림뿐
function isShell(url) {
  return url.origin === self.location.origin && (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname.startsWith("/hero/"));
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // 화면 이동: 늘 서버에서 받고, 연결이 없을 때만 오프라인 안내
  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  // 앱 틀: 저장한 것이 있으면 바로 쓰고, 없으면 받아서 저장
  if (isShell(url)) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) await cache.put(req, await stamped(res.clone()));
        return res;
      }),
    );
  }
  // 그 밖(/api·화면 데이터·Supabase·글꼴 등)은 손대지 않는다 — 브라우저가 그대로 서버에 묻는다
});

// 로그아웃 등에서 보내는 신호
self.addEventListener("message", (event) => {
  if (event.data?.type === "clear") {
    event.waitUntil(caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))));
  }
});
