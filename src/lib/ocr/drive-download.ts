import { createBrowserClient } from "@supabase/ssr";
import { supabaseEnv } from "@/lib/supabase/env";

// 드라이브 파일을 실무자 브라우저로 받아 온다 — 글자 인식용 (ADR-032).
// 앱 서버(Vercel)를 거치지 않고 Edge Function `intake-import`의 download를 로그인 세션으로 직접 부른다
// (Vercel 응답 한도 약 4.5MB). 받은 파일은 메모리에만 두고 저장하지 않는다.
// supabase.functions.invoke는 image·pdf 응답을 글자로 읽어 버려서 fetch로 직접 부른다.

const FUNCTION = "intake-import";

export async function fetchDriveFile(driveId: string, signal?: AbortSignal): Promise<Blob> {
  const { url, key } = supabaseEnv();
  const supabase = createBrowserClient(url, key); // 브라우저에서는 한 번 만든 것을 다시 쓴다
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw new Error("로그인이 필요합니다. 다시 로그인해 주세요");

  let res: Response;
  try {
    res = await fetch(`${url}/functions/v1/${FUNCTION}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${session.access_token}`, apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "download", driveId }),
      cache: "no-store",
      signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new Error("파일 읽기 함수에 연결하지 못했습니다 (함수에 download가 배포되었는지 확인)");
  }

  if (!res.ok) {
    const detail = (await res.json().catch(() => null)) as { error?: string; msg?: string } | null;
    if (res.status === 404 && !detail?.error) throw new Error("파일 읽기 함수가 아직 배포되지 않았습니다 (관리자 문의)");
    throw new Error(detail?.error ?? detail?.msg ?? `드라이브 파일을 받지 못했습니다 (${res.status})`);
  }
  return res.blob();
}
