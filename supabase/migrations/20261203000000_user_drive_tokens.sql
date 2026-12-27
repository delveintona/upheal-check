-- 실무자 본인의 구글 계정으로 드라이브에 올리기 위한 연결 (ADR-071).
-- 리프레시 토큰은 앱 서버가 암호화해(AES-256-GCM, 키는 서버 환경변수 DRIVE_TOKEN_KEY) 넣는다. 이 표에는 암호문만 있고 키는 DB에 없다.
-- 본인 행만 읽고 쓰고 지운다. 다른 사람·익명은 접근할 수 없다.
-- 실행: Supabase SQL Editor에서 통째로 실행. 여러 번 실행해도 안전하다. 앱은 이 표가 없어도 동작한다(연결 버튼만 "아직 준비되지 않음").

create table if not exists public.user_drive_tokens (
  user_id            uuid primary key references auth.users (id) on delete cascade,
  refresh_token_enc  text not null,
  google_email       text,
  connected_at       timestamptz not null default now()
);

alter table public.user_drive_tokens enable row level security;

drop policy if exists user_drive_tokens_own on public.user_drive_tokens;
create policy user_drive_tokens_own on public.user_drive_tokens
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.user_drive_tokens from public, anon;
grant select, insert, update, delete on public.user_drive_tokens to authenticated;

-- 되돌리기: drop table public.user_drive_tokens;
