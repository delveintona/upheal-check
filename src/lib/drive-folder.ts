// 구글 드라이브 폴더 ID (ADR-041) — 설정 화면의 폴더 연결 칸과 서버 액션이 같이 쓴다.

// 폴더 주소 전체(…/folders/<ID>?usp=sharing)를 넣어도 ID만 쓴다. 빈 값은 그대로 빈 값(연결 끊기).
export function driveFolderIdOf(raw: string) {
  const v = raw.trim();
  return v.match(/folders\/([\w-]+)/)?.[1] ?? v.match(/[?&]id=([\w-]+)/)?.[1] ?? v.split(/[?#/]/)[0];
}

// DB check(org_drive_folders.folder_id)와 같은 모양
export const DRIVE_FOLDER_ID = /^[A-Za-z0-9_-]{10,100}$/;
