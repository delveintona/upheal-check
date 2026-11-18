-- 가상 인테이크 시드 (MVP 시연용)
-- 모든 내용은 지어낸 것이다. 실존 인물·실제 국가·실제 사건과 무관하며, 국가는 A국/B국/C국으로만 표기한다.
-- 실제 인테이크는 어필·멘토 합의 전까지 절대 이 파일이나 DB에 넣지 않는다 (CLAUDE.md, ADR-005).
--
-- 실행: Supabase SQL Editor에서 마이그레이션 적용 후 실행. 다시 실행해도 중복 삽입되지 않는다.

insert into public.intakes (case_no, received_at, source, language, raw_text, status, is_detained)
values
  ('예시-001', '2026-10-02', 'form', '영어',
   E'[Intake form]\nWhen did you leave your country: 2025, spring\nReason: Armed conflict reached my town. Our house was damaged and the road to the next city was closed.\nWhat do you need: Legal advice on my refugee application interview.',
   'reviewing', false),

  ('예시-002', '2026-10-04', 'mail', '한국어',
   E'안녕하세요. 인테이크 폼을 어떻게 쓰는지 몰라서 메일로 보냅니다.\n저는 C국 출신이고 정치 집회에 참여한 뒤 여러 번 경찰서에 불려 갔습니다.\n1차 심사에서 불인정을 받았고 이의신청 기한이 다가오고 있습니다.\n도움을 받을 수 있을지 알고 싶습니다.',
   'new', false),

  ('예시-003', '2026-10-05', 'form', '프랑스어',
   E'[Formulaire]\nPays: B\nMotif: Inondations répétées, notre village a été évacué deux fois.\nSituation actuelle: Je suis retenu(e) à l''aéroport depuis trois jours.\nBesoin: Aide urgente.',
   'reviewing', true),

  ('예시-004', '2026-10-07', 'form', '영어',
   E'[Intake form]\nReason: War. Mobilisation notice was sent to my address.\nAdditional information requested by staff: date of the notice, place.\n(Applicant has not yet replied.)',
   'needs_info', false),

  -- 국가·접수일 누락 사례 → UI에서 "미입력"으로 표시되어야 한다 (test.md 엣지)
  ('예시-005', null, 'other', null,
   E'전화 상담 메모를 옮겨 적음.\n종교 활동 때문에 가족과 갈등이 있었고 귀국하면 처벌받을 수 있다고 함.\n출신국과 입국 날짜는 아직 확인하지 못함.',
   'new', false),

  -- 긴 진술 사례 (다국어·특수문자 깨짐 확인용)
  ('예시-006', '2026-10-11', 'mail', '영어/한국어',
   E'Hello,\n\nI am writing on behalf of myself and my younger sibling. We are from country B.\n\n'
   || repeat(E'Our neighbourhood was shelled several times; we moved between shelters. 우리는 여러 대피소를 옮겨 다녔습니다. — «…» ‘…’ ※ ①②③\n', 40)
   || E'\nWe arrived in Korea and applied for refugee status. We would like to know what documents we should prepare.\n\nThank you.',
   'in_progress', false)
on conflict (case_no) do nothing;

insert into public.intake_tags (intake_id, country, reason, tagged_by)
select i.id, t.country, t.reason, null
from (values
  ('예시-001', 'A국', 'war'),
  ('예시-002', 'C국', 'political'),
  ('예시-003', 'B국', 'disaster'),
  ('예시-004', 'A국', 'war'),
  ('예시-005', null,  'religion'),
  ('예시-006', 'B국', 'war')
) as t(case_no, country, reason)
join public.intakes i on i.case_no = t.case_no
on conflict (intake_id) do nothing;
