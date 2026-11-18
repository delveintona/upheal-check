-- Upheal 초기 스키마 (design.md §3, §5-1)
-- 원칙: 전 테이블 RLS, 원문(raw_text) 불변, anon 접근 전면 거부.

-- ============================================================
-- 1. 테이블
-- ============================================================

create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  name       text not null default '',
  -- 기본값은 최소 권한(applicant). staff 승격은 SQL Editor에서 관리자가 수동으로.
  role       text not null default 'applicant' check (role in ('staff', 'applicant')),
  created_at timestamptz not null default now()
);

create table public.intakes (
  id              uuid primary key default gen_random_uuid(),
  case_no         text not null unique,
  received_at     date,                       -- 누락 가능 → UI에서 "미입력"
  source          text not null default 'other' check (source in ('mail', 'form', 'other')),
  language        text,
  raw_text        text not null,              -- 불변 (아래 트리거)
  raw_attachments jsonb not null default '[]'::jsonb,
  status          text not null default 'new'
                  check (status in ('new', 'reviewing', 'needs_info', 'in_progress')),
  assignee_id     uuid references public.profiles (id) on delete set null,
  is_detained     boolean not null default false,
  created_at      timestamptz not null default now()
);

create index intakes_status_idx on public.intakes (status);
create index intakes_received_at_idx on public.intakes (received_at);

-- MVP에서는 인테이크당 정리 항목 1행.
create table public.intake_tags (
  id         uuid primary key default gen_random_uuid(),
  intake_id  uuid not null unique references public.intakes (id) on delete restrict,
  country    text,
  reason     text check (reason in ('war', 'disaster', 'political', 'religion', 'other')),
  extra      jsonb not null default '{}'::jsonb,
  tagged_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  tagged_at  timestamptz not null default now()
);

create index intake_tags_country_idx on public.intake_tags (country);
create index intake_tags_reason_idx on public.intake_tags (reason);

create table public.status_history (
  id          uuid primary key default gen_random_uuid(),
  intake_id   uuid not null references public.intakes (id) on delete restrict,
  from_status text,
  to_status   text not null,
  changed_by  uuid references public.profiles (id) on delete set null,
  changed_at  timestamptz not null default now()
);

create index status_history_intake_idx on public.status_history (intake_id, changed_at);

-- ============================================================
-- 2. 헬퍼 함수
-- ============================================================

-- RLS 정책 안에서 profiles를 다시 RLS로 조회하면 재귀가 생기므로 security definer.
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'staff'
  );
$$;

revoke all on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated;

-- ============================================================
-- 3. 트리거
-- ============================================================

-- 3-1. 가입 시 profiles 행 자동 생성 (role = applicant)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', ''));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 3-2. 원문 불변: service_role·postgres를 포함한 누구도 원문을 바꾸거나 인테이크를 지울 수 없다.
create or replace function public.prevent_raw_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.raw_text is distinct from old.raw_text
     or new.raw_attachments is distinct from old.raw_attachments
     or new.case_no is distinct from old.case_no then
    raise exception '원문은 수정할 수 없습니다 (intake %)', old.id
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger intakes_raw_immutable
  before update on public.intakes
  for each row execute function public.prevent_raw_change();

create or replace function public.prevent_intake_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '인테이크는 삭제할 수 없습니다 (intake %)', old.id
    using errcode = 'check_violation';
end;
$$;

create trigger intakes_no_delete
  before delete on public.intakes
  for each row execute function public.prevent_intake_delete();

-- 3-3. 상태 변경 이력 자동 기록 (클라이언트가 이력을 위조하거나 빠뜨릴 수 없음)
create or replace function public.log_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    insert into public.status_history (intake_id, from_status, to_status, changed_by)
    values (new.id, old.status, new.status, auth.uid());
  end if;
  return new;
end;
$$;

create trigger intakes_status_history
  after update of status on public.intakes
  for each row execute function public.log_status_change();

-- ============================================================
-- 4. 권한 (GRANT) — RLS 이전의 1차 방어선
-- ============================================================

revoke all on public.profiles, public.intakes, public.intake_tags, public.status_history
  from anon, authenticated;

grant select on public.profiles to authenticated;

grant select, insert on public.intakes to authenticated;
-- 원문 컬럼에는 UPDATE 권한 자체를 주지 않는다.
grant update (status, assignee_id, is_detained) on public.intakes to authenticated;

grant select, insert on public.intake_tags to authenticated;
grant update (country, reason, extra, tagged_by, tagged_at) on public.intake_tags to authenticated;

grant select on public.status_history to authenticated;

-- ============================================================
-- 5. RLS
-- ============================================================

alter table public.profiles       enable row level security;
alter table public.intakes        enable row level security;
alter table public.intake_tags    enable row level security;
alter table public.status_history enable row level security;

-- profiles: 본인 행 + staff는 담당자 이름 표시를 위해 전체 조회. INSERT/UPDATE 정책 없음(역할 자가 승격 차단).
create policy profiles_select_self on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

create policy profiles_select_staff on public.profiles
  for select to authenticated
  using ((select public.is_staff()));

-- intakes: staff만. DELETE 정책 없음.
create policy intakes_select_staff on public.intakes
  for select to authenticated
  using ((select public.is_staff()));

create policy intakes_insert_staff on public.intakes
  for insert to authenticated
  with check ((select public.is_staff()));

create policy intakes_update_staff on public.intakes
  for update to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

-- intake_tags: staff만. DELETE 정책 없음.
create policy intake_tags_select_staff on public.intake_tags
  for select to authenticated
  using ((select public.is_staff()));

create policy intake_tags_insert_staff on public.intake_tags
  for insert to authenticated
  with check ((select public.is_staff()));

create policy intake_tags_update_staff on public.intake_tags
  for update to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

-- status_history: staff 조회만. INSERT는 트리거(security definer)로만.
create policy status_history_select_staff on public.status_history
  for select to authenticated
  using ((select public.is_staff()));
