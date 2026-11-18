-- ============================================================
-- 단체별 사건 분리 · 관리자 · 공유 DB · 단체별 드라이브 (ADR-041)
-- ============================================================
-- Supabase 대시보드 → SQL Editor → New query에 이 파일 전체를 붙여 넣고 Run.
-- begin … commit 한 묶음이라 중간에 실패하면 아무것도 바뀌지 않는다. 한 번만 실행한다
-- (두 번째 실행은 "organizations already exists"로 멈추고 아무것도 바꾸지 않는다).
--
-- 바뀌는 것
--   1. organizations(단체) 표. 지금 있는 실무자·사건은 모두 '공익법센터 어필' 소속이 된다.
--   2. profiles: 소속 단체(org_id), 관리자 표시(is_admin), 역할에 승인 대기(pending)·거절(rejected).
--   3. intakes: 소속 단체(org_id, 바꿀 수 없음). 접수번호는 단체 안에서만 겹치지 않으면 된다.
--   4. RLS: 실무자는 자기 단체의 사건·정리 항목·이력·보완 요청·동료만 본다.
--   5. 배정: 다른 사람의 배정은 관리자만 바꾼다. 실무자는 미배정 사건을 자기가 맡거나, 자기 배정을 푼다.
--   6. 실무자 가입 신청(단체 선택) → 그 단체 관리자가 승인·거절.
--   7. 사건의 "발생 시기"(연도) 칸.
--   8. 공유 DB: shared_cases(국가·발생 연도·사유만) + 정보 공유 요청(share_requests).
--   9. 단체별 구글 드라이브 폴더(org_drive_folders).
--  10. 신청자 포털로 들어온 건이 갈 단체(app_settings.applicant_org_id).
--
-- 바뀌지 않는 것: 원문 불변 트리거, 삭제 금지, 신청자 함수의 동작, service_role을 쓰지 않는 원칙.
--
-- 실행한 뒤 할 일 (맨 아래 "실행 후" 참고)
--   - 단체마다 관리자 1명을 SQL로 지정한다.
--   - intake-import 함수가 단체를 구분하도록 고쳐 배포하기 전에는 다른 단체 실무자를 승인하지 않는다
--     (지금 함수는 실무자면 누구에게나 어필 드라이브 목록을 준다).

begin;

-- ============================================================
-- 1. 단체
-- ============================================================

create table public.organizations (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique check (code ~ '^[a-z0-9-]{2,20}$'),  -- 드라이브 키 이름·활동 소개 글에 쓰는 짧은 코드
  name       text not null unique,
  created_at timestamptz not null default now()
);

insert into public.organizations (code, name) values ('apil', '공익법센터 어필');

alter table public.organizations enable row level security;
revoke all on public.organizations from anon, authenticated;
-- 단체 이름은 공개 정보다. 로그인 전 가입 신청 화면이 목록을 읽는다. 추가·수정은 SQL Editor에서만.
grant select on public.organizations to anon, authenticated;

create policy organizations_read on public.organizations
  for select to anon, authenticated
  using (true);

-- ============================================================
-- 2. profiles — 소속 단체 · 관리자 · 승인 대기
-- ============================================================

alter table public.profiles
  add column org_id   uuid references public.organizations (id) on delete restrict,
  add column is_admin boolean not null default false;

-- role에 걸린 기존 check를 이름과 상관없이 지우고 다시 만든다
do $$
declare
  c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_attribute att
      on att.attrelid = con.conrelid and att.attnum = any (con.conkey)
    where con.conrelid = 'public.profiles'::regclass
      and con.contype = 'c'
      and att.attname = 'role'
  loop
    execute format('alter table public.profiles drop constraint %I', c.conname);
  end loop;
end
$$;

-- 지금 있는 실무자는 모두 어필 소속
update public.profiles
  set org_id = (select id from public.organizations where code = 'apil')
  where role = 'staff';

alter table public.profiles
  add constraint profiles_role_check
    check (role in ('staff', 'applicant', 'pending', 'rejected')),
  -- 실무자·승인 대기에는 반드시 단체가 있다
  add constraint profiles_org_required
    check (role not in ('staff', 'pending') or org_id is not null),
  -- 관리자는 실무자만
  add constraint profiles_admin_is_staff
    check (not is_admin or role = 'staff');

create index profiles_org_idx on public.profiles (org_id);

-- ============================================================
-- 3. 헬퍼 함수
-- ============================================================

-- 내 단체. 실무자가 아니면 null → "org_id = my_org()"가 거짓이 되어 아무것도 보이지 않는다.
create or replace function public.my_org()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select org_id from public.profiles
  where id = auth.uid() and role = 'staff';
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'staff' and is_admin
  );
$$;

revoke all on function public.my_org(), public.is_admin() from public, anon;
grant execute on function public.my_org(), public.is_admin() to authenticated;

-- ============================================================
-- 4. intakes — 소속 단체
-- ============================================================

alter table public.intakes
  add column org_id uuid references public.organizations (id) on delete restrict;

-- 지금 있는 사건은 모두 어필 소속 (원문 불변 트리거는 org_id를 아직 막지 않는다)
update public.intakes
  set org_id = (select id from public.organizations where code = 'apil');

alter table public.intakes
  alter column org_id set not null,
  alter column org_id set default public.my_org();  -- 앱은 org_id를 보내지 않는다 — 저장하는 사람의 단체로 들어간다

create index intakes_org_idx on public.intakes (org_id);

-- 접수번호는 단체 안에서만 겹치지 않으면 된다 (두 단체가 같은 번호 체계를 쓸 수 있다)
alter table public.intakes drop constraint if exists intakes_case_no_key;
alter table public.intakes add constraint intakes_org_case_no_key unique (org_id, case_no);

-- 원문 불변 트리거에 org_id 추가 — 사건을 다른 단체로 옮길 수 없다
create or replace function public.prevent_raw_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.raw_text is distinct from old.raw_text
     or new.raw_attachments is distinct from old.raw_attachments
     or new.case_no is distinct from old.case_no
     or new.applicant_id is distinct from old.applicant_id
     or new.org_id is distinct from old.org_id then
    raise exception '원문은 수정할 수 없습니다 (intake %)', old.id
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- ============================================================
-- 5. RLS — 자기 단체만
-- ============================================================

-- profiles: 본인 행(그대로) + 같은 단체 사람(담당자 이름, 승인 대기 목록)
drop policy profiles_select_staff on public.profiles;

create policy profiles_select_org on public.profiles
  for select to authenticated
  using (org_id = (select public.my_org()));

-- intakes
drop policy intakes_select_staff on public.intakes;
drop policy intakes_insert_staff on public.intakes;
drop policy intakes_update_staff on public.intakes;

create policy intakes_select_org on public.intakes
  for select to authenticated
  using (org_id = (select public.my_org()));

create policy intakes_insert_org on public.intakes
  for insert to authenticated
  with check (org_id = (select public.my_org()));

create policy intakes_update_org on public.intakes
  for update to authenticated
  using (org_id = (select public.my_org()))
  with check (org_id = (select public.my_org()));

-- intake_tags · status_history · info_requests: 딸린 사건이 내 단체 것일 때만
drop policy intake_tags_select_staff on public.intake_tags;
drop policy intake_tags_insert_staff on public.intake_tags;
drop policy intake_tags_update_staff on public.intake_tags;

create policy intake_tags_select_org on public.intake_tags
  for select to authenticated
  using (exists (select 1 from public.intakes i
                 where i.id = intake_tags.intake_id and i.org_id = (select public.my_org())));

create policy intake_tags_insert_org on public.intake_tags
  for insert to authenticated
  with check (exists (select 1 from public.intakes i
                      where i.id = intake_tags.intake_id and i.org_id = (select public.my_org())));

create policy intake_tags_update_org on public.intake_tags
  for update to authenticated
  using (exists (select 1 from public.intakes i
                 where i.id = intake_tags.intake_id and i.org_id = (select public.my_org())))
  with check (exists (select 1 from public.intakes i
                      where i.id = intake_tags.intake_id and i.org_id = (select public.my_org())));

drop policy status_history_select_staff on public.status_history;

create policy status_history_select_org on public.status_history
  for select to authenticated
  using (exists (select 1 from public.intakes i
                 where i.id = status_history.intake_id and i.org_id = (select public.my_org())));

drop policy info_requests_select_staff on public.info_requests;
drop policy info_requests_insert_staff on public.info_requests;
drop policy info_requests_update_staff on public.info_requests;

create policy info_requests_select_org on public.info_requests
  for select to authenticated
  using (exists (select 1 from public.intakes i
                 where i.id = info_requests.intake_id and i.org_id = (select public.my_org())));

create policy info_requests_insert_org on public.info_requests
  for insert to authenticated
  with check (exists (select 1 from public.intakes i
                      where i.id = info_requests.intake_id and i.org_id = (select public.my_org())));

create policy info_requests_update_org on public.info_requests
  for update to authenticated
  using (exists (select 1 from public.intakes i
                 where i.id = info_requests.intake_id and i.org_id = (select public.my_org())))
  with check (exists (select 1 from public.intakes i
                      where i.id = info_requests.intake_id and i.org_id = (select public.my_org())));

-- ============================================================
-- 6. 배정 권한 — 다른 사람의 배정은 관리자만
-- ============================================================

create or replace function public.guard_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_old uuid;
begin
  if tg_op = 'UPDATE' then
    v_old := old.assignee_id;
  end if;
  if new.assignee_id is not distinct from v_old then
    return new;
  end if;

  -- 담당자는 같은 단체의 실무자여야 한다 (누가 바꾸든)
  if new.assignee_id is not null and not exists (
    select 1 from public.profiles p
    where p.id = new.assignee_id and p.role = 'staff' and p.org_id = new.org_id
  ) then
    raise exception '담당자는 같은 단체의 실무자여야 합니다' using errcode = 'check_violation';
  end if;

  -- SQL Editor(로그인 사용자 없음)와 관리자는 자유롭게
  if v_uid is null or public.is_admin() then
    return new;
  end if;
  -- 실무자: 미배정 사건을 내가 맡기
  if new.assignee_id = v_uid and v_old is null then
    return new;
  end if;
  -- 실무자: 내 배정 풀기
  if new.assignee_id is null and v_old = v_uid then
    return new;
  end if;

  raise exception '다른 사람의 배정은 관리자만 바꿀 수 있습니다' using errcode = 'insufficient_privilege';
end;
$$;

create trigger intakes_guard_assignment
  before insert or update of assignee_id on public.intakes
  for each row execute function public.guard_assignment();

-- ============================================================
-- 7. 실무자 가입 신청 → 관리자 승인
-- ============================================================

-- 가입할 때 고른 단체(raw_user_meta_data.org_id)가 실제로 있으면 "승인 대기", 아니면 지금처럼 신청자.
-- 이 값은 가입자가 보내는 것이라 믿지 않는다 — 승인 대기는 아무 자료도 볼 수 없는 역할이다.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_raw text := new.raw_user_meta_data ->> 'org_id';
  v_org uuid;
begin
  if v_raw ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select o.id into v_org from public.organizations o where o.id = v_raw::uuid;
  end if;

  insert into public.profiles (id, name, role, org_id)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'name', ''), 40),
    case when v_org is null then 'applicant' else 'pending' end,
    v_org
  );
  return new;
end;
$$;

-- 관리자가 자기 단체의 승인 대기 신청을 승인(실무자)하거나 거절한다
create or replace function public.decide_staff_request(p_user uuid, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '관리자만 가입 신청을 처리할 수 있습니다' using errcode = 'insufficient_privilege';
  end if;

  update public.profiles
    set role = case when p_approve then 'staff' else 'rejected' end
    where id = p_user and role = 'pending' and org_id = public.my_org();

  if not found then
    raise exception '승인 대기 중인 신청이 아닙니다' using errcode = 'check_violation';
  end if;
end;
$$;

revoke all on function public.decide_staff_request(uuid, boolean) from public, anon;
grant execute on function public.decide_staff_request(uuid, boolean) to authenticated;

-- ============================================================
-- 8. 발생 시기 (연도)
-- ============================================================

-- 박해가 일어난 해. 실무자가 원문을 보고 적는다(비워 둘 수 있다). 공유 DB에 올릴 때 이 값을 불러온다.
alter table public.intake_tags
  add column occurred_year smallint check (occurred_year between 1950 and 2100);

grant update (occurred_year) on public.intake_tags to authenticated;

-- ============================================================
-- 9. 공유 DB — 국가 · 발생 연도 · 사유만
-- ============================================================

-- 다른 단체 실무자에게 보이는 표. 사건을 가리키는 값(사건 id·접수번호·등록한 사람·시각)을 두지 않는다.
-- 올릴지 말지는 사건을 가진 단체가 건마다 정한다(자동으로 올라가지 않는다).
create table public.shared_cases (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations (id) on delete restrict,  -- 어느 단체에 요청할지
  country       text not null check (btrim(country) <> '' and length(country) <= 60),
  occurred_year smallint check (occurred_year between 1950 and 2100),                    -- 모르면 비움
  reason        text not null check (reason in ('war', 'disaster', 'political', 'religion', 'other')),
  registered_on date not null default (now() at time zone 'Asia/Seoul')::date            -- 날짜까지만
);

create index shared_cases_org_idx on public.shared_cases (org_id);
create index shared_cases_country_idx on public.shared_cases (country);

-- 올린 단체만 보는 표: 이 공유 건이 우리 어느 사건인지, 누가 올렸는지
create table public.shared_case_sources (
  shared_case_id uuid primary key references public.shared_cases (id) on delete cascade,
  org_id         uuid not null references public.organizations (id) on delete restrict,
  intake_id      uuid references public.intakes (id) on delete restrict,   -- 아프로에 없는 예전 사건을 직접 적었으면 null
  registered_by  uuid references public.profiles (id) on delete set null,
  registered_at  timestamptz not null default now()
);

-- 한 사건은 한 번만 올린다
create unique index shared_case_sources_one_per_intake
  on public.shared_case_sources (intake_id) where intake_id is not null;

alter table public.shared_cases        enable row level security;
alter table public.shared_case_sources enable row level security;

revoke all on public.shared_cases, public.shared_case_sources from anon, authenticated;
-- 읽기만. 등록·내리기는 아래 함수로만 한다.
grant select on public.shared_cases, public.shared_case_sources to authenticated;

-- 승인된 실무자면 어느 단체든 공유 목록을 본다
create policy shared_cases_select_staff on public.shared_cases
  for select to authenticated
  using ((select public.is_staff()));

create policy shared_case_sources_select_org on public.shared_case_sources
  for select to authenticated
  using (org_id = (select public.my_org()));

-- 공유 DB에 등록. p_intake를 주면 우리 단체 사건과 묶는다(다른 단체에는 보이지 않는다).
create or replace function public.register_shared_case(
  p_country text,
  p_reason  text,
  p_year    integer default null,
  p_intake  uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := public.my_org();
  v_id  uuid;
begin
  if v_org is null then
    raise exception '실무자만 등록할 수 있습니다' using errcode = 'insufficient_privilege';
  end if;

  if p_intake is not null then
    if not exists (select 1 from public.intakes i where i.id = p_intake and i.org_id = v_org) then
      raise exception '우리 단체의 사건이 아닙니다' using errcode = 'insufficient_privilege';
    end if;
    if exists (select 1 from public.shared_case_sources s where s.intake_id = p_intake) then
      raise exception '이미 공유 DB에 올린 사건입니다' using errcode = 'unique_violation';
    end if;
  end if;

  insert into public.shared_cases (org_id, country, occurred_year, reason)
  values (v_org, btrim(p_country), p_year, p_reason)
  returning id into v_id;

  insert into public.shared_case_sources (shared_case_id, org_id, intake_id, registered_by)
  values (v_id, v_org, p_intake, auth.uid());

  return v_id;
end;
$$;

-- 공유 DB에서 내리기 — 올린 단체의 실무자. 딸린 요청도 함께 지워진다(사건 자료가 아니다).
create or replace function public.withdraw_shared_case(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.shared_cases
    where id = p_id and org_id = public.my_org();

  if not found then
    raise exception '우리 단체가 올린 건이 아닙니다' using errcode = 'insufficient_privilege';
  end if;
end;
$$;

revoke all on function public.register_shared_case(text, text, integer, uuid), public.withdraw_shared_case(uuid)
  from public, anon;
grant execute on function public.register_shared_case(text, text, integer, uuid), public.withdraw_shared_case(uuid)
  to authenticated;

-- ============================================================
-- 10. 정보 공유 요청
-- ============================================================

-- 아프로는 요청과 답을 전하기만 한다. 수락해도 사건 내용이 다른 단체로 넘어가지 않는다 — 실제 자료는 단체끼리 주고받는다.
create table public.share_requests (
  id             uuid primary key default gen_random_uuid(),
  shared_case_id uuid not null references public.shared_cases (id) on delete cascade,
  from_org       uuid not null references public.organizations (id) on delete restrict,
  to_org         uuid not null references public.organizations (id) on delete restrict,
  message        text not null check (btrim(message) <> '' and length(message) <= 1000),
  requested_by   uuid references public.profiles (id) on delete set null,
  requested_at   timestamptz not null default now(),
  status         text not null default 'open' check (status in ('open', 'accepted', 'declined')),
  reply          text check (length(reply) <= 1000),
  answered_by    uuid references public.profiles (id) on delete set null,
  answered_at    timestamptz,
  check (from_org <> to_org)
);

-- 같은 건에 같은 단체가 열어 둔 요청은 하나만
create unique index share_requests_one_open
  on public.share_requests (shared_case_id, from_org) where status = 'open';
create index share_requests_to_idx on public.share_requests (to_org, status);
create index share_requests_from_idx on public.share_requests (from_org, requested_at);

alter table public.share_requests enable row level security;
revoke all on public.share_requests from anon, authenticated;
grant select on public.share_requests to authenticated;

-- 보낸 단체와 받은 단체만 본다
create policy share_requests_select_parties on public.share_requests
  for select to authenticated
  using ((select public.my_org()) in (from_org, to_org));

create or replace function public.request_share(p_shared_case uuid, p_message text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := public.my_org();
  v_to  uuid;
  v_id  uuid;
begin
  if v_org is null then
    raise exception '실무자만 요청할 수 있습니다' using errcode = 'insufficient_privilege';
  end if;

  select s.org_id into v_to from public.shared_cases s where s.id = p_shared_case;
  if v_to is null then
    raise exception '공유 DB에 없는 건입니다' using errcode = 'check_violation';
  end if;
  if v_to = v_org then
    raise exception '우리 단체가 올린 건입니다' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from public.share_requests r
    where r.shared_case_id = p_shared_case and r.from_org = v_org and r.status = 'open'
  ) then
    raise exception '이미 요청해 답을 기다리는 건입니다' using errcode = 'unique_violation';
  end if;

  insert into public.share_requests (shared_case_id, from_org, to_org, message, requested_by)
  values (p_shared_case, v_org, v_to, btrim(p_message), auth.uid())
  returning id into v_id;

  return v_id;
end;
$$;

-- 받은 단체의 관리자가 수락·거절한다 (단체 밖으로 정보를 내보내는 결정)
create or replace function public.answer_share_request(p_id uuid, p_accept boolean, p_reply text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '관리자만 공유 요청에 답할 수 있습니다' using errcode = 'insufficient_privilege';
  end if;

  update public.share_requests
    set status      = case when p_accept then 'accepted' else 'declined' end,
        reply       = nullif(btrim(coalesce(p_reply, '')), ''),
        answered_by = auth.uid(),
        answered_at = now()
    where id = p_id and to_org = public.my_org() and status = 'open';

  if not found then
    raise exception '답할 수 있는 요청이 아닙니다' using errcode = 'check_violation';
  end if;
end;
$$;

revoke all on function public.request_share(uuid, text), public.answer_share_request(uuid, boolean, text)
  from public, anon;
grant execute on function public.request_share(uuid, text), public.answer_share_request(uuid, boolean, text)
  to authenticated;

-- ============================================================
-- 11. 단체별 구글 드라이브 폴더
-- ============================================================

-- 폴더 ID만 둔다. 구글 키는 지금처럼 Edge Function Secrets에만 — 단체마다 서비스 계정을 따로 써서
-- 다른 단체의 폴더 ID를 알아도 읽을 수 없게 한다(함수 쪽 변경은 ADR-041의 다음 단계).
create table public.org_drive_folders (
  org_id    uuid primary key references public.organizations (id) on delete cascade,
  folder_id text not null unique check (folder_id ~ '^[A-Za-z0-9_-]{10,100}$'),
  set_by    uuid references public.profiles (id) on delete set null,
  set_at    timestamptz not null default now()
);

alter table public.org_drive_folders enable row level security;
revoke all on public.org_drive_folders from anon, authenticated;
grant select on public.org_drive_folders to authenticated;

create policy org_drive_folders_select_org on public.org_drive_folders
  for select to authenticated
  using (org_id = (select public.my_org()));

-- 관리자가 자기 단체의 폴더를 정한다. 빈 값이면 연결을 끊는다.
create or replace function public.set_drive_folder(p_folder text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org    uuid := public.my_org();
  v_folder text := nullif(btrim(coalesce(p_folder, '')), '');
begin
  if not public.is_admin() then
    raise exception '관리자만 드라이브 폴더를 바꿀 수 있습니다' using errcode = 'insufficient_privilege';
  end if;

  if v_folder is null then
    delete from public.org_drive_folders where org_id = v_org;
    return;
  end if;

  if exists (select 1 from public.org_drive_folders d where d.folder_id = v_folder and d.org_id <> v_org) then
    raise exception '다른 단체가 이미 연결한 폴더입니다' using errcode = 'unique_violation';
  end if;

  insert into public.org_drive_folders (org_id, folder_id, set_by)
  values (v_org, v_folder, auth.uid())
  on conflict (org_id) do update
    set folder_id = excluded.folder_id, set_by = excluded.set_by, set_at = now();
end;
$$;

revoke all on function public.set_drive_folder(text) from public, anon;
grant execute on function public.set_drive_folder(text) to authenticated;

-- ============================================================
-- 12. 신청자 포털로 들어온 건이 갈 단체
-- ============================================================

-- 포털은 여전히 꺼져 있다(ADR-008). 켰을 때 신청자가 낸 건은 이 단체로 들어간다. 바꾸는 것은 SQL Editor에서만.
alter table public.app_settings
  add column applicant_org_id uuid references public.organizations (id) on delete restrict;

update public.app_settings
  set applicant_org_id = (select id from public.organizations where code = 'apil');

-- submit_intake: 20261016010000_phase3.sql의 것과 같고, 달라진 곳은 v_org 세 군데뿐이다 (표시: ← 추가)
create or replace function public.submit_intake(p_answers jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_org     uuid := (select s.applicant_org_id from public.app_settings s where s.id);  -- ← 추가
  v_case_no text;
  v_intake  uuid;
  v_raw     text := '';
  v_reason  text := nullif(p_answers ->> 'reason', '');
  v_country text := nullif(btrim(coalesce(p_answers ->> 'country', '')), '');
  sections  text[][] := array[
    ['country',  '출신국 / Country of origin'],
    ['when',     '언제 / When'],
    ['where',    '어디서 / Where'],
    ['who',      '누가 / Who'],
    ['what',     '무슨 일이 있었나요 / What happened'],
    ['why',      '왜 돌아갈 수 없나요 / Why you cannot return'],
    ['location', '지금 머무는 곳 / Current location'],
    ['needs',    '필요한 도움 / Help needed']
  ];
  i int;
  v_text text;
begin
  if v_uid is null or not public.is_applicant() then
    raise exception '신청자 계정만 제출할 수 있습니다' using errcode = 'insufficient_privilege';
  end if;
  if not public.portal_enabled() then
    raise exception '신청자 포털이 아직 열리지 않았습니다' using errcode = 'insufficient_privilege';
  end if;
  if v_org is null then                                                                 -- ← 추가
    raise exception '요청을 받을 단체가 정해지지 않았습니다' using errcode = 'check_violation';
  end if;
  if coalesce(btrim(p_answers ->> 'what'), '') = '' then
    raise exception '"무슨 일이 있었나요" 항목은 비워 둘 수 없습니다' using errcode = 'check_violation';
  end if;
  if v_reason is not null and v_reason not in ('war', 'disaster', 'political', 'religion', 'other') then
    v_reason := null;
  end if;

  for i in 1 .. array_length(sections, 1) loop
    v_text := p_answers ->> sections[i][1];
    if sections[i][1] = 'location' then
      v_text := case v_text
        when 'detained' then '공항 또는 외국인보호소에 구금됨 (Detained at an airport or immigration detention centre)'
        when 'other'    then '그 외 장소 (Elsewhere)'
        else null end;
    end if;
    v_raw := v_raw || '[' || sections[i][2] || ']' || E'\n'
                   || coalesce(nullif(v_text, ''), '(작성하지 않음 / Not answered)') || E'\n\n';
  end loop;

  v_case_no := '온라인-' || to_char(now() at time zone 'Asia/Seoul', 'YYMMDD') || '-'
               || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  insert into public.intakes (case_no, received_at, source, language, raw_text, applicant_id, org_id)  -- ← org_id 추가
  values (
    v_case_no,
    (now() at time zone 'Asia/Seoul')::date,
    'form',
    nullif(btrim(coalesce(p_answers ->> 'language', '')), ''),
    rtrim(v_raw, E'\n'),
    v_uid,
    v_org
  )
  returning id into v_intake;

  -- 신청자가 고른 국가·사유는 정리 항목 초안으로만 넣는다 (tagged_by = null → 실무자 확인 전)
  if v_country is not null or v_reason is not null then
    insert into public.intake_tags (intake_id, country, reason, tagged_by)
    values (v_intake, v_country, v_reason, null);
  end if;

  delete from public.applicant_drafts where applicant_id = v_uid;
  return v_case_no;
end;
$$;

commit;

-- ============================================================
-- 확인 — 실행 뒤 결과 1행을 본다: 0 · 0 · 0 · 1 이면 적용된 것
-- ============================================================

select
  (select count(*) from public.profiles where role = 'staff' and org_id is null) as staff_without_org,    -- 0
  (select count(*) from public.intakes where org_id is null)                     as intakes_without_org,  -- 0
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity)      as tables_without_rls,   -- 0
  (select count(*) from public.organizations)                                    as organizations;        -- 1

-- ============================================================
-- 실행 후 (따로, 직접)
-- ============================================================
-- 1) 단체마다 관리자 지정 — 이메일 자리에 실제 관리자 계정을 넣는다(저장소에는 적지 않는다):
--      update public.profiles set is_admin = true
--      where id = (select id from auth.users where email = '<관리자 이메일>');
--
-- 2) 단체 간 기능을 가상 데이터로 시험하려면 가상 단체를 하나 더 둔다:
--      insert into public.organizations (code, name) values ('example-b', '예시 단체 B');
--    그 단체로 가입 신청한 시험 계정은 SQL로 승인한다(첫 관리자는 승인해 줄 사람이 없다):
--      update public.profiles set role = 'staff', is_admin = true
--      where id = (select id from auth.users where email = '<시험 계정 이메일>');
--
-- 되돌리기: 다른 단체 사건이 한 건이라도 들어온 뒤에는 되돌리면 단체 사이에 사건이 서로 보인다.
--   그 전이라면 새 표 5개(share_requests, shared_case_sources, shared_cases, org_drive_folders, organizations)와
--   새 칸·함수·트리거를 지우고 20261016000000_init.sql·20261016010000_phase3.sql의 정책·함수를 다시 만든다.
