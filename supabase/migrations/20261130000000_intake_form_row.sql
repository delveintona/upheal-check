-- 인테이크 응답 시트 한 줄을 열 순서 그대로 담는 칸 (ADR-063).
-- 구글폼 응답처럼 첫 줄이 열 제목인 CSV는 "열 제목: 값" 줄로 원문(raw_text)을 만든다. 그 과정에서 빈 칸이 빠지고 제목이 같은
-- 문항(Q17/Q18 등)이 구분되지 않는다. 그래서 같은 줄을 [{h: 열 제목, v: 값}] 배열(빈 칸 포함, 열 순서 그대로)로도 둔다.
-- 원문(raw_text)은 그대로 두고, 이 칸은 가져올 때 한 번만 쓴다(고치는 화면·API 없음). 기존 사건은 비어 있고 앱은 원문 줄로 읽는다.
-- 실행: Supabase SQL Editor에서 통째로 실행. 앱은 이 칸이 없어도 동작한다(그때는 새 사건도 원문 줄로만 읽는다).

alter table public.intakes
  add column form_row jsonb check (form_row is null or jsonb_typeof(form_row) = 'array');

-- 기존 intakes insert 권한이 열 단위가 아니라 테이블 단위이므로 별도 grant는 필요 없다.
-- 수정은 막는다: update 권한은 (status, assignee_id, is_detained)에만 있다.
