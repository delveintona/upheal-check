-- Phase 3 점검: 보완 요청 · 신청자 포털 스위치 · 신청자 격리
-- 전제: 20261016010000_phase3.sql 적용, staff 계정 1개 이상, 시드 인테이크 존재.
-- SQL Editor에 전체를 붙여 넣고 실행하면 결과표가 나온다.
-- 시험용 신청자 계정 2개를 잠시 만들었다가, 모든 변경과 함께 되돌린다 (DB에 흔적 없음).

do $$
declare
  staff   uuid := (select id from public.profiles where role = 'staff' limit 1);
  target  uuid := (select id from public.intakes where applicant_id is null order by case_no limit 1);
  app1    uuid := gen_random_uuid();
  app2    uuid := gen_random_uuid();
  req     uuid;
  my_req  uuid;
  my_case text;
  n int;
  m int;
  s text;
  b boolean;
  r text[] := array_fill(null::text, array[14]);
begin
  if staff is null or target is null then
    raise exception 'staff 계정과 시드 인테이크가 필요합니다.';
  end if;

  begin  -- 전체를 감싸 마지막에 되돌린다
    -- P1 포털 스위치 기본값은 꺼짐
    select applicant_portal_enabled into b from public.app_settings;
    r[1] := case when b = false then 'PASS' else 'FAIL: 켜져 있음' end;

    -- P2 staff 보완 요청 → 인테이크 상태가 needs_info, 이력 기록
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
      set local role authenticated;
      update public.intakes set status = 'reviewing' where id = target;
      insert into public.info_requests (intake_id, items, message)
        values (target, array['when'], '시험') returning id into req;
      reset role;
      select status into s from public.intakes where id = target;
      select count(*) into n from public.status_history
        where intake_id = target and to_status = 'needs_info' and changed_by = staff;
      r[2] := case when s = 'needs_info' and n >= 1 then 'PASS' else 'FAIL: status=' || s || ', 이력=' || n end;
    exception when others then r[2] := 'FAIL: ' || sqlerrm; reset role;
    end;

    -- P3 staff도 보완 요청 내용은 수정 불가
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
      set local role authenticated;
      update public.info_requests set message = '변조' where id = req;
      r[3] := 'FAIL: 수정됨';
    exception
      when insufficient_privilege or check_violation then r[3] := 'PASS';
      when others then r[3] := 'FAIL: ' || sqlerrm;
    end;
    reset role;

    -- P4 staff도 보완 요청 이력 삭제 불가
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
      set local role authenticated;
      delete from public.info_requests where id = req;
      r[4] := 'FAIL: 삭제됨';
    exception
      when insufficient_privilege or check_violation then r[4] := 'PASS';
      when others then r[4] := 'FAIL: ' || sqlerrm;
    end;
    reset role;

    -- 시험용 신청자 2명 (가입 트리거가 role=applicant 프로필을 만든다)
    insert into auth.users (id, email, aud, role) values
      (app1, 'rls-test-1@example.invalid', 'authenticated', 'authenticated'),
      (app2, 'rls-test-2@example.invalid', 'authenticated', 'authenticated');

    -- P5 신청자는 intakes를 직접 볼 수 없다
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', app1, 'role', 'authenticated')::text, true);
      set local role authenticated;
      select count(*) into n from public.intakes;
      r[5] := case when n = 0 then 'PASS (0건)' else 'FAIL: ' || n || '건' end;
    exception when others then r[5] := 'FAIL: ' || sqlerrm;
    end;
    reset role;

    -- P6 신청자는 intakes에 직접 넣을 수 없다
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', app1, 'role', 'authenticated')::text, true);
      set local role authenticated;
      insert into public.intakes (case_no, raw_text) values ('시험-직접', '시험');
      r[6] := 'FAIL: 삽입됨';
    exception
      when insufficient_privilege then r[6] := 'PASS';
      when others then r[6] := 'FAIL: ' || sqlerrm;
    end;
    reset role;

    -- P7 포털이 꺼져 있으면 제출 거부
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', app1, 'role', 'authenticated')::text, true);
      set local role authenticated;
      perform public.submit_intake('{"what": "시험"}'::jsonb);
      r[7] := 'FAIL: 제출됨';
    exception
      when insufficient_privilege then r[7] := 'PASS';
      when others then r[7] := 'FAIL: ' || sqlerrm;
    end;
    reset role;

    -- P8 포털이 꺼져 있으면 임시 저장도 거부
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', app1, 'role', 'authenticated')::text, true);
      set local role authenticated;
      insert into public.applicant_drafts (answers) values ('{"what": "시험"}');
      r[8] := 'FAIL: 저장됨';
    exception
      when insufficient_privilege then r[8] := 'PASS';
      when others then r[8] := 'FAIL: ' || sqlerrm;
    end;
    reset role;

    -- 이하 포털을 잠시 켠 상태에서 (마지막에 되돌림)
    update public.app_settings set applicant_portal_enabled = true;

    -- P9 신청자 제출 → 답변이 원문에 그대로, 본인 현황에 1건
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', app1, 'role', 'authenticated')::text, true);
      set local role authenticated;
      my_case := public.submit_intake(
        '{"country": "A국", "reason": "war", "what": "  공백과   줄바꿈\n그대로  ", "location": "detained"}'::jsonb);
      select count(*) into m from public.my_submissions();
      reset role;
      select count(*) into n from public.intakes
        where case_no = my_case and applicant_id = app1
          and position(E'  공백과   줄바꿈\n그대로  ' in raw_text) > 0;
      r[9] := case when n = 1 and m = 1 then 'PASS (' || my_case || ')' else 'FAIL: 원문 불일치 또는 현황 누락' end;
    exception when others then r[9] := 'FAIL: ' || sqlerrm; reset role;
    end;

    -- P10 다른 신청자는 남의 제출 건을 볼 수 없다
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', app2, 'role', 'authenticated')::text, true);
      set local role authenticated;
      select count(*) into n from public.my_submissions();
      r[10] := case when n = 0 then 'PASS (0건)' else 'FAIL: ' || n || '건 보임' end;
    exception when others then r[10] := 'FAIL: ' || sqlerrm;
    end;
    reset role;

    -- staff가 신청자 건에 보완 요청
    perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
    set local role authenticated;
    insert into public.info_requests (intake_id, items)
      select id, array['where'] from public.intakes where case_no = my_case
      returning id into my_req;
    reset role;

    -- P11 다른 신청자는 남의 보완 요청에 답할 수 없다
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', app2, 'role', 'authenticated')::text, true);
      set local role authenticated;
      perform public.respond_info_request(my_req, '남의 답변');
      r[11] := 'FAIL: 답변됨';
    exception
      when insufficient_privilege then r[11] := 'PASS';
      when others then r[11] := 'FAIL: ' || sqlerrm;
    end;
    reset role;

    -- P12 본인은 1회 답변 가능, 두 번째는 거부
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', app1, 'role', 'authenticated')::text, true);
      set local role authenticated;
      perform public.respond_info_request(my_req, '첫 답변');
      begin
        perform public.respond_info_request(my_req, '두 번째');
        r[12] := 'FAIL: 두 번 답변됨';
      exception when check_violation then r[12] := 'PASS';
      end;
    exception when others then r[12] := 'FAIL: ' || sqlerrm;
    end;
    reset role;

    -- P13 신청자는 info_requests 테이블을 직접 볼 수 없다 (함수로만)
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', app1, 'role', 'authenticated')::text, true);
      set local role authenticated;
      select count(*) into n from public.info_requests;
      r[13] := case when n = 0 then 'PASS (0건)' else 'FAIL: ' || n || '건' end;
    exception when others then r[13] := 'FAIL: ' || sqlerrm;
    end;
    reset role;

    -- P14 제출자(applicant_id)는 관리자 권한으로도 바꿀 수 없다
    begin
      update public.intakes set applicant_id = app2 where case_no = my_case;
      r[14] := 'FAIL: 변경됨';
    exception
      when check_violation then r[14] := 'PASS';
      when others then r[14] := 'FAIL: ' || sqlerrm;
    end;

    raise exception using errcode = 'P0001', message = '__rollback__';
  exception
    when sqlstate 'P0001' then null;  -- 시험 중 변경 전부 되돌림
  end;

  for i in 1 .. 14 loop
    perform set_config('upheal.p' || i, coalesce(r[i], 'FAIL: 실행되지 않음'), false);
  end loop;
end;
$$;

select id, 시나리오, current_setting('upheal.p' || n, true) as 결과
from (values
  (1,  'P1',  '신청자 포털 스위치 기본값은 꺼짐'),
  (2,  'P2',  '보완 요청 → 상태 needs_info + 이력 기록'),
  (3,  'P3',  'staff도 보완 요청 내용 수정 거부'),
  (4,  'P4',  'staff도 보완 요청 이력 삭제 거부'),
  (5,  'P5',  '신청자는 intakes 직접 조회 0건'),
  (6,  'P6',  '신청자는 intakes 직접 삽입 거부'),
  (7,  'P7',  '포털 꺼짐 → 제출 거부'),
  (8,  'P8',  '포털 꺼짐 → 임시 저장 거부'),
  (9,  'P9',  '제출 시 답변이 원문에 글자 그대로 + 본인 현황 1건'),
  (10, 'P10', '다른 신청자에게 남의 제출 건 0건'),
  (11, 'P11', '남의 보완 요청에 답변 거부'),
  (12, 'P12', '본인 답변 1회만, 두 번째 거부'),
  (13, 'P13', '신청자는 info_requests 직접 조회 0건'),
  (14, 'P14', '관리자 권한으로도 제출자 변경 거부 (트리거)')
) as t(n, id, 시나리오)
order by n;
