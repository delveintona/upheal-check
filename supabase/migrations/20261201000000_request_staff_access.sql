-- ============================================================
-- 구글 로그인 뒤 실무자 가입 신청 (ADR-064)
-- ============================================================
-- Supabase 대시보드 → SQL Editor → New query에 이 파일 전체를 붙여 넣고 Run. 여러 번 실행해도 안전하다.
--
-- 구글로 처음 들어온 사람은 가입할 때 단체를 고를 수 없어(OAuth는 가입 값을 못 싣는다) handle_new_user가
-- 신청자(applicant)로 만든다. 이 함수는 "로그인한 신청자 본인"이 단체를 골라 '승인 대기(pending)'가 되게 한다.
--
-- 안전 장치
--   - 바꾸는 것은 role = 'pending'과 org_id뿐이다. staff·is_admin으로는 절대 바꾸지 않는다 —
--     staff가 되려면 그 단체 관리자가 decide_staff_request로 승인해야 한다(ADR-041).
--   - 현재 role이 applicant인 본인만, 이메일이 확인된 계정만, 없는 단체는 거절한다.
--   - 이미 사건을 제출한 신청자는 바꿀 수 없다(신청자 이력과 실무자 계정이 섞이지 않게).
--   - 테이블·RLS 정책·handle_new_user는 바꾸지 않는다. profiles에 직접 update 권한을 주지도 않는다.

create or replace function public.request_staff_access(p_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception '로그인이 필요합니다' using errcode = 'insufficient_privilege';
  end if;

  if p_org is null or not exists (select 1 from public.organizations o where o.id = p_org) then
    raise exception '고른 단체를 찾을 수 없습니다' using errcode = 'check_violation';
  end if;

  if not exists (select 1 from auth.users u where u.id = v_uid and u.email_confirmed_at is not null) then
    raise exception '이메일 확인이 끝난 계정만 신청할 수 있습니다' using errcode = 'insufficient_privilege';
  end if;

  if exists (select 1 from public.intakes i where i.applicant_id = v_uid) then
    raise exception '이미 조력 요청을 제출한 계정은 실무자로 바꿀 수 없습니다' using errcode = 'check_violation';
  end if;

  update public.profiles
    set role = 'pending', org_id = p_org
    where id = v_uid and role = 'applicant';

  if not found then
    raise exception '신청자 계정만 실무자 가입을 신청할 수 있습니다' using errcode = 'check_violation';
  end if;
end;
$$;

revoke all on function public.request_staff_access(uuid) from public, anon;
grant execute on function public.request_staff_access(uuid) to authenticated;

-- 확인: 1행 — 함수가 있고 anon은 실행할 수 없으면 true · false
select
  exists (select 1 from pg_proc where proname = 'request_staff_access' and pronamespace = 'public'::regnamespace) as function_exists,  -- true
  has_function_privilege('anon', 'public.request_staff_access(uuid)', 'execute')                                  as anon_can_run;     -- false

-- 되돌리기: drop function public.request_staff_access(uuid);
