-- RLS·원문 불변 점검 (test.md 보안 시나리오)
-- Supabase SQL Editor에 전체를 붙여 넣고 실행하면 마지막에 결과표가 나온다.
-- 데이터를 바꾸는 시험은 모두 되돌린다 (DB에 흔적이 남지 않음).
-- 전제: profiles에 role = 'staff'인 계정이 1개 이상 있어야 한다.

do $$
declare
  staff    uuid := (select id from public.profiles where role = 'staff' limit 1);
  outsider uuid := gen_random_uuid();   -- 로그인은 했지만 staff가 아닌 사용자 흉내
  target   uuid := (select id from public.intakes order by case_no limit 1);
  n int;
  r1 text; r2 text; r3 text; r4 text; r5 text; r6 text;
  r7 text; r8 text; r9 text; r10 text; r11 text;
begin
  if staff is null then
    raise exception 'staff 계정이 없습니다. README의 staff 승격 SQL을 먼저 실행하세요.';
  end if;
  if target is null then
    raise exception '인테이크가 없습니다. supabase/seed.sql을 먼저 실행하세요.';
  end if;

  -- T1 비로그인(anon)은 intakes 조회 불가
  begin
    set local role anon;
    select count(*) into n from public.intakes;
    r1 := 'FAIL: ' || n || '건 조회됨';
  exception
    when insufficient_privilege then r1 := 'PASS';
    when others then r1 := 'FAIL: ' || sqlerrm;
  end;
  reset role;

  -- T2 staff는 intakes 조회 가능
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.intakes;
    r2 := case when n > 0 then 'PASS (' || n || '건)' else 'FAIL: 0건' end;
  exception when others then r2 := 'FAIL: ' || sqlerrm;
  end;
  reset role;

  -- T3 staff는 정리 항목(intake_tags) 조회 가능
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.intake_tags;
    r3 := case when n > 0 then 'PASS (' || n || '건)' else 'FAIL: 0건' end;
  exception when others then r3 := 'FAIL: ' || sqlerrm;
  end;
  reset role;

  -- T4 staff도 원문(raw_text) 수정 불가
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
    set local role authenticated;
    update public.intakes set raw_text = raw_text || ' (변조)' where id = target;
    r4 := 'FAIL: 수정됨';
  exception
    when insufficient_privilege or check_violation then r4 := 'PASS';
    when others then r4 := 'FAIL: ' || sqlerrm;
  end;
  reset role;

  -- T5 staff도 인테이크 삭제 불가
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
    set local role authenticated;
    delete from public.intakes where id = target;
    get diagnostics n = row_count;
    r5 := case when n = 0 then 'PASS (0건 삭제)' else 'FAIL: 삭제됨' end;
  exception
    when insufficient_privilege or check_violation then r5 := 'PASS';
    when others then r5 := 'FAIL: ' || sqlerrm;
  end;
  reset role;

  -- T6 staff 상태 변경 → status_history 자동 기록 (끝나면 되돌림)
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
    set local role authenticated;
    update public.intakes
      set status = case when status = 'new' then 'reviewing' else 'new' end
      where id = target;
    reset role;
    select count(*) into n from public.status_history
      where intake_id = target and changed_by = staff;
    r6 := case when n >= 1 then 'PASS' else 'FAIL: 이력 없음' end;
    raise exception using errcode = 'P0001', message = '__rollback__';
  exception
    when sqlstate 'P0001' then null;   -- 시험용 변경 되돌리기
    when others then r6 := 'FAIL: ' || sqlerrm;
  end;
  reset role;

  -- T7 staff가 아닌 로그인 사용자는 intakes를 볼 수 없음
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', outsider, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.intakes;
    r7 := case when n = 0 then 'PASS (0건)' else 'FAIL: ' || n || '건 조회됨' end;
  exception when others then r7 := 'FAIL: ' || sqlerrm;
  end;
  reset role;

  -- T8 staff가 아닌 사용자는 status_history도 볼 수 없음
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', outsider, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.status_history;
    r8 := case when n = 0 then 'PASS (0건)' else 'FAIL: ' || n || '건 조회됨' end;
  exception when others then r8 := 'FAIL: ' || sqlerrm;
  end;
  reset role;

  -- T9 누구도 스스로 staff로 승격할 수 없음
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', outsider, 'role', 'authenticated')::text, true);
    set local role authenticated;
    update public.profiles set role = 'staff' where id = outsider;
    r9 := 'FAIL: UPDATE 허용됨';
  exception
    when insufficient_privilege then r9 := 'PASS';
    when others then r9 := 'FAIL: ' || sqlerrm;
  end;
  reset role;

  -- T10 관리자 권한(RLS 우회)으로도 원문 수정 불가 — 트리거
  begin
    update public.intakes set raw_text = raw_text || ' (변조)' where id = target;
    r10 := 'FAIL: 수정됨';
  exception
    when check_violation then r10 := 'PASS';
    when others then r10 := 'FAIL: ' || sqlerrm;
  end;

  -- T11 관리자 권한으로도 인테이크 삭제 불가 — 트리거
  begin
    delete from public.intakes where id = target;
    r11 := 'FAIL: 삭제됨';
  exception
    when check_violation then r11 := 'PASS';
    when others then r11 := 'FAIL: ' || sqlerrm;
  end;

  perform set_config('upheal.r1', r1, false);
  perform set_config('upheal.r2', r2, false);
  perform set_config('upheal.r3', r3, false);
  perform set_config('upheal.r4', r4, false);
  perform set_config('upheal.r5', r5, false);
  perform set_config('upheal.r6', r6, false);
  perform set_config('upheal.r7', r7, false);
  perform set_config('upheal.r8', r8, false);
  perform set_config('upheal.r9', r9, false);
  perform set_config('upheal.r10', r10, false);
  perform set_config('upheal.r11', r11, false);
end;
$$;

select id, 시나리오, current_setting('upheal.r' || n, true) as 결과
from (values
  (1,  'T1',  '비로그인(anon)은 intakes 조회 거부'),
  (2,  'T2',  'staff는 intakes 조회 가능'),
  (3,  'T3',  'staff는 정리 항목 조회 가능'),
  (4,  'T4',  'staff도 원문 수정 거부'),
  (5,  'T5',  'staff도 인테이크 삭제 거부'),
  (6,  'T6',  '상태 변경 시 status_history 자동 기록'),
  (7,  'T7',  '비staff 로그인 사용자는 intakes 0건'),
  (8,  'T8',  '비staff 로그인 사용자는 status_history 0건'),
  (9,  'T9',  '스스로 staff 승격 불가'),
  (10, 'T10', '관리자 권한으로도 원문 수정 거부 (트리거)'),
  (11, 'T11', '관리자 권한으로도 인테이크 삭제 거부 (트리거)')
) as t(n, id, 시나리오)
order by n;
