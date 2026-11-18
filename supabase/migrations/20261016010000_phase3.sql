-- Phase 3: 보완 요청 이력 · 신청자(난민) 포털 · 첨삭형 피드백
-- 원칙 (ADR-008):
--   - 신청자 포털은 app_settings.applicant_portal_enabled = false 가 기본값이다.
--     실데이터 합의(ADR-005) 전까지 켜지 않는다. 꺼져 있으면 DB 함수가 제출·저장을 거부한다.
--   - 신청자는 intakes·intake_tags·info_requests 테이블을 직접 읽거나 쓰지 못한다.
--     본인 제출 현황·답변은 security definer 함수로만 다룬다.
--   - 신청자 진술과 보완 답변도 원문이다. 한 번 제출하면 바꿀 수 없다.

-- ============================================================
-- 1. 앱 설정 (단일 행)
-- ============================================================

create table public.app_settings (
  id                       boolean primary key default true check (id),
  applicant_portal_enabled boolean not null default false,
  updated_at               timestamptz not null default now()
);

insert into public.app_settings default values;

alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
grant select on public.app_settings to anon, authenticated;
-- UPDATE 권한 없음: 스위치는 관리자가 SQL Editor에서만 바꾼다.

create policy app_settings_read on public.app_settings
  for select to anon, authenticated
  using (true);

create or replace function public.portal_enabled()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select applicant_portal_enabled from public.app_settings where id), false);
$$;

create or replace function public.is_applicant()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'applicant'
  );
$$;

revoke all on function public.portal_enabled(), public.is_applicant() from public, anon;
grant execute on function public.portal_enabled(), public.is_applicant() to authenticated;

-- ============================================================
-- 2. intakes.applicant_id — 신청자가 직접 제출한 건
-- ============================================================

alter table public.intakes
  add column applicant_id uuid references public.profiles (id) on delete set null;

create index intakes_applicant_idx on public.intakes (applicant_id);

-- 원문 불변 트리거에 applicant_id 추가 (제출자를 바꿔치기할 수 없게)
create or replace function public.prevent_raw_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.raw_text is distinct from old.raw_text
     or new.raw_attachments is distinct from old.raw_attachments
     or new.case_no is distinct from old.case_no
     or new.applicant_id is distinct from old.applicant_id then
    raise exception '원문은 수정할 수 없습니다 (intake %)', old.id
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- ============================================================
-- 3. 보완 요청 (info_requests)
-- ============================================================

create table public.info_requests (
  id            uuid primary key default gen_random_uuid(),
  intake_id     uuid not null references public.intakes (id) on delete restrict,
  items         text[] not null default '{}'
                check (items <@ array['when', 'where', 'who', 'what', 'why', 'documents', 'other']::text[]),
  message       text,
  requested_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  requested_at  timestamptz not null default now(),
  response_text text,             -- 신청자 답변 원문 (불변)
  responded_at  timestamptz,
  resolved_at   timestamptz,
  resolved_by   uuid references public.profiles (id) on delete set null,
  check (cardinality(items) > 0 or coalesce(btrim(message), '') <> '')
);

create index info_requests_intake_idx on public.info_requests (intake_id, requested_at);
create index info_requests_open_idx on public.info_requests (resolved_at) where resolved_at is null;

revoke all on public.info_requests from anon, authenticated;
grant select on public.info_requests to authenticated;
grant insert (intake_id, items, message) on public.info_requests to authenticated;
grant update (resolved_at, resolved_by) on public.info_requests to authenticated;

alter table public.info_requests enable row level security;

create policy info_requests_select_staff on public.info_requests
  for select to authenticated
  using ((select public.is_staff()));

create policy info_requests_insert_staff on public.info_requests
  for insert to authenticated
  with check ((select public.is_staff()));

create policy info_requests_update_staff on public.info_requests
  for update to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

-- 요청 내용·답변 원문은 바뀌지 않는다 (해결 표시만 가능). 함수 경유 답변 1회만 허용.
create or replace function public.guard_info_request()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.intake_id is distinct from old.intake_id
     or new.items is distinct from old.items
     or new.message is distinct from old.message
     or new.requested_by is distinct from old.requested_by
     or new.requested_at is distinct from old.requested_at then
    raise exception '보완 요청 내용은 수정할 수 없습니다' using errcode = 'check_violation';
  end if;
  if old.response_text is not null
     and (new.response_text is distinct from old.response_text
          or new.responded_at is distinct from old.responded_at) then
    raise exception '신청자 답변은 수정할 수 없습니다' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger info_requests_guard
  before update on public.info_requests
  for each row execute function public.guard_info_request();

create or replace function public.prevent_info_request_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '보완 요청 이력은 삭제할 수 없습니다' using errcode = 'check_violation';
end;
$$;

create trigger info_requests_no_delete
  before delete on public.info_requests
  for each row execute function public.prevent_info_request_delete();

-- 보완 요청을 만들면 인테이크 상태가 "보완 요청"으로 바뀐다 (이력은 기존 트리거가 남긴다)
create or replace function public.mark_needs_info()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.intakes set status = 'needs_info'
  where id = new.intake_id and status <> 'needs_info';
  return new;
end;
$$;

create trigger info_requests_mark_needs_info
  after insert on public.info_requests
  for each row execute function public.mark_needs_info();

-- ============================================================
-- 4. 신청자 작성 중 폼 (applicant_drafts)
-- ============================================================

create table public.applicant_drafts (
  id           uuid primary key default gen_random_uuid(),
  applicant_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  answers      jsonb not null default '{}'::jsonb,
  updated_at   timestamptz not null default now()
);

-- 신청자당 작성 중 폼 1개
create unique index applicant_drafts_one_per_user on public.applicant_drafts (applicant_id);

revoke all on public.applicant_drafts from anon, authenticated;
grant select, delete on public.applicant_drafts to authenticated;
grant insert (answers) on public.applicant_drafts to authenticated;
grant update (answers, updated_at) on public.applicant_drafts to authenticated;

alter table public.applicant_drafts enable row level security;

-- 포털이 꺼져 있으면 임시 저장도 막는다 (개인정보가 클라우드에 쌓이지 않게)
create policy drafts_select_own on public.applicant_drafts
  for select to authenticated
  using (applicant_id = (select auth.uid()));

create policy drafts_insert_own on public.applicant_drafts
  for insert to authenticated
  with check (
    applicant_id = (select auth.uid())
    and (select public.is_applicant())
    and (select public.portal_enabled())
  );

create policy drafts_update_own on public.applicant_drafts
  for update to authenticated
  using (applicant_id = (select auth.uid()))
  with check (applicant_id = (select auth.uid()) and (select public.portal_enabled()));

create policy drafts_delete_own on public.applicant_drafts
  for delete to authenticated
  using (applicant_id = (select auth.uid()));

-- ============================================================
-- 5. 신청자 함수
-- ============================================================

-- 5-1. 제출: 답변을 정해진 순서의 원문으로 만들어 intakes에 넣는다. 답변 내용은 한 글자도 바꾸지 않는다.
create or replace function public.submit_intake(p_answers jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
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

  insert into public.intakes (case_no, received_at, source, language, raw_text, applicant_id)
  values (
    v_case_no,
    (now() at time zone 'Asia/Seoul')::date,
    'form',
    nullif(btrim(coalesce(p_answers ->> 'language', '')), ''),
    rtrim(v_raw, E'\n'),
    v_uid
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

-- 5-2. 내 제출 현황 (원문·담당자·내부 태그는 돌려주지 않는다)
create or replace function public.my_submissions()
returns table (
  case_no       text,
  received_at   date,
  status        text,
  open_requests jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    i.case_no,
    i.received_at,
    i.status,
    coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id,
               'items', r.items,
               'message', r.message,
               'requested_at', r.requested_at,
               'responded', r.response_text is not null
             ) order by r.requested_at)
      from public.info_requests r
      where r.intake_id = i.id and r.resolved_at is null
    ), '[]'::jsonb) as open_requests
  from public.intakes i
  where i.applicant_id = auth.uid()
  order by i.created_at desc;
$$;

-- 5-3. 보완 요청에 답변 (1회, 이후 수정 불가)
create or replace function public.respond_info_request(p_request_id uuid, p_text text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_done  boolean;
begin
  if not public.portal_enabled() then
    raise exception '신청자 포털이 아직 열리지 않았습니다' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(btrim(p_text), '') = '' then
    raise exception '답변이 비어 있습니다' using errcode = 'check_violation';
  end if;

  select i.applicant_id, r.response_text is not null or r.resolved_at is not null
    into v_owner, v_done
  from public.info_requests r
  join public.intakes i on i.id = r.intake_id
  where r.id = p_request_id;

  if v_owner is null or v_owner <> auth.uid() then
    raise exception '답변할 수 없는 요청입니다' using errcode = 'insufficient_privilege';
  end if;
  if v_done then
    raise exception '이미 답변했거나 종료된 요청입니다' using errcode = 'check_violation';
  end if;

  update public.info_requests
    set response_text = p_text, responded_at = now()
    where id = p_request_id;
end;
$$;

revoke all on function public.submit_intake(jsonb), public.my_submissions(), public.respond_info_request(uuid, text)
  from public, anon;
grant execute on function public.submit_intake(jsonb), public.my_submissions(), public.respond_info_request(uuid, text)
  to authenticated;
