import { driveLink } from "@/lib/drive-user";

// 설정의 "내 구글 드라이브" (ADR-071) — 연결하면 서류·접수 사건을 올릴 때 내 구글 계정 권한으로 올라간다(그 계정이 폴더의 편집자여야 한다).
// 연결하지 않으면 단체 서비스 계정으로 올라간다. 읽기(확인 대기·파일 열기)는 늘 서비스 계정이다.
const NOTE: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: "내 구글 드라이브를 연결했습니다." },
  disconnected: { ok: true, text: "연결을 해제했습니다." },
  denied: { ok: false, text: "구글에서 동의하지 않아 연결하지 않았습니다." },
  norefresh: { ok: false, text: "구글이 장기 연결 정보를 주지 않았습니다. 구글 계정의 '서드파티 앱 및 서비스'에서 이 앱을 지운 뒤 다시 연결하세요." },
  notready: { ok: false, text: "연결 기능이 아직 준비되지 않았습니다 (관리자가 구글 연결 설정을 해야 합니다)." },
  error: { ok: false, text: "연결하지 못했습니다. 잠시 뒤 다시 시도하세요." },
};

export async function DriveLink({ userId, status }: { userId: string; status?: string }) {
  const link = await driveLink(userId);
  const note = status ? NOTE[status] : undefined;
  return (
    <div className="space-y-2 px-4 py-3 text-[14px]">
      <p className="text-ink-soft">
        {link.connected ? (
          <>
            <span className="font-medium text-green-700">연결됨</span>
            {link.email ? ` · ${link.email}` : ""} — 서류를 올릴 때 이 구글 계정의 권한으로 올라갑니다. 이 계정이 연결 폴더의 편집자여야 합니다.
          </>
        ) : (
          <>연결하지 않았습니다 — 서류는 단체 서비스 계정으로 올라갑니다. 내 구글 계정이 편집자인 폴더에 내 이름으로 올리려면 연결하세요.</>
        )}
      </p>
      {link.tableMissing ? (
        <p className="text-warn">연결 기능이 아직 준비되지 않았습니다 (관리자 문의 — 마이그레이션 실행).</p>
      ) : link.connected ? (
        <form action="/api/google-drive/disconnect" method="post">
          <button type="submit" className="h-8 rounded-lg border border-line-strong bg-white px-3 text-xs font-medium hover:bg-canvas">
            연결 해제
          </button>
        </form>
      ) : link.ready ? (
        <a href="/api/google-drive/connect" className="inline-flex h-8 items-center rounded-lg bg-ink px-3 text-xs font-medium text-white hover:bg-accent-dark">
          내 구글 드라이브 연결
        </a>
      ) : (
        <p className="text-muted">구글 연결 설정(OAuth 클라이언트·암호 키)이 아직 없어 연결할 수 없습니다.</p>
      )}
      {note && (
        <p role="status" className={note.ok ? "text-ok" : "text-danger"}>
          {note.text}
        </p>
      )}
    </div>
  );
}
