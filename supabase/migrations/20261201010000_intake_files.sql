-- 사건에 올리는 문서(직접 작성한 사건의 첨부 · 나중에 추가하는 문서)를 보관한다 (ADR-066).
-- 파일은 Supabase Storage의 비공개 버킷 intake-files에, 파일 정보(이름·크기·어느 문항·누가 올렸나)는 intake_files 표에 둔다.
-- 가상·비식별 파일만 올린다(CLAUDE.md). 한 파일 4MB(앱 서버 요청 한도). 파일 지우기·고치기 화면은 만들지 않는다.
-- 실행: Supabase SQL Editor에서 통째로 실행. 여러 번 실행해도 안전하다. 앱은 이 표가 없어도 동작한다(올리기만 "아직 준비되지 않음").

insert into storage.buckets (id, name, public, file_size_limit)
values ('intake-files', 'intake-files', false, 4194304)
on conflict (id) do update set public = false, file_size_limit = 4194304;

create table if not exists public.intake_files (
  id          uuid primary key default gen_random_uuid(),
  intake_id   uuid not null references public.intakes (id) on delete cascade,
  path        text not null unique,                          -- <단체 id>/<사건 id>/<파일 id>-<이름>
  name        text not null check (char_length(name) between 1 and 255),
  size        integer not null check (size >= 0),
  mime        text,
  question_id text check (question_id is null or question_id ~ '^Q[0-9]{2}$'),  -- 폼 문항에 붙인 파일이면 그 문항, 아니면 비움
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists intake_files_intake_idx on public.intake_files (intake_id);

alter table public.intake_files enable row level security;

-- 같은 단체의 사건에 붙은 파일만 보고 올린다 (intakes와 같은 규칙)
drop policy if exists intake_files_select_org on public.intake_files;
create policy intake_files_select_org on public.intake_files
  for select to authenticated
  using (exists (select 1 from public.intakes i where i.id = intake_id and i.org_id = (select public.my_org())));

drop policy if exists intake_files_insert_org on public.intake_files;
create policy intake_files_insert_org on public.intake_files
  for insert to authenticated
  with check (
    uploaded_by = auth.uid()
    and exists (select 1 from public.intakes i where i.id = intake_id and i.org_id = (select public.my_org()))
  );

revoke all on public.intake_files from public, anon;
grant select, insert on public.intake_files to authenticated;

-- 저장소 정책: 폴더의 첫 이름이 내 단체 id인 파일만 (읽기·올리기). 고치기·지우기는 열지 않는다.
drop policy if exists intake_files_storage_select on storage.objects;
create policy intake_files_storage_select on storage.objects
  for select to authenticated
  using (bucket_id = 'intake-files' and (storage.foldername(name))[1] = (select public.my_org())::text);

drop policy if exists intake_files_storage_insert on storage.objects;
create policy intake_files_storage_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'intake-files' and (storage.foldername(name))[1] = (select public.my_org())::text);

-- 확인: 2행 — 버킷이 비공개로 있고(false) 표가 있으면 true
select
  (select not public from storage.buckets where id = 'intake-files') as bucket_private,   -- true
  to_regclass('public.intake_files') is not null                      as table_exists;      -- true

-- 되돌리기: drop table public.intake_files; delete from storage.buckets where id = 'intake-files';
