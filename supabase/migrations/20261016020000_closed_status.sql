-- 종결(closed) 처리 단계 추가 (ADR-016)
-- Supabase 대시보드 → SQL Editor → New query에 이 파일 전체를 붙여 넣고 Run.
-- 바뀌는 것: intakes.status 허용값에 'closed'만 더한다. 테이블·RLS·권한·트리거는 그대로.
--   - 상태 변경 이력 트리거(log_status_change)는 값과 무관하게 그대로 기록한다.
--   - 종결된 건에 보완 요청을 기록하면 기존 트리거가 'needs_info'로 되돌린다(다시 열림).
-- 여러 번 실행해도 결과가 같다.
-- 되돌리기: 종결 건을 다른 상태로 바꾼 뒤, 아래 check를 원래 4개 값으로 다시 만든다.

-- 1) status에 걸린 기존 check 제약을 이름과 상관없이 지운다
do $$
declare
  c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_attribute att
      on att.attrelid = con.conrelid and att.attnum = any (con.conkey)
    where con.conrelid = 'public.intakes'::regclass
      and con.contype = 'c'
      and att.attname = 'status'
  loop
    execute format('alter table public.intakes drop constraint %I', c.conname);
  end loop;
end
$$;

-- 2) 종결을 포함한 5개 값으로 다시 만든다
alter table public.intakes
  add constraint intakes_status_check
  check (status in ('new', 'reviewing', 'needs_info', 'in_progress', 'closed'));

-- 3) 확인: 결과 1행에 'closed'가 보이면 적용된 것
select conname, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.intakes'::regclass and conname = 'intakes_status_check';
