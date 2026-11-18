-- 시연용 가상 사건 새로 맞추기 (예시-001~012)
-- 모든 내용은 지어낸 것이다. 실존 인물·실제 국가·실제 사건과 무관하며, 국가는 A국/B국/C국으로만 표기한다.
-- 실제 인테이크는 어필·멘토 합의 전까지 절대 넣지 않는다 (CLAUDE.md, ADR-005).
--
-- 실행: Supabase SQL Editor(아프로 프로젝트)에 통째로 붙여 넣고 Run. 여러 번 실행해도 중복되지 않는다.
-- 하는 일: ① 기존 예시-001~006의 접수일을 오늘 기준으로 다시 맞춘다 (원문·상태·담당자·정리 항목은 그대로)
--          ② 예시-007~012를 새로 넣는다 (이미 있으면 건너뜀) — 대시보드 곡선·상태·국가가 다양하게 보이도록
-- 예시-005는 접수일이 비어 있는 사례("미입력" 표시 확인용)라서 그대로 둔다.

-- ① 접수일 다시 맞추기
update public.intakes i
set received_at = current_date - v.days_ago
from (values
  ('예시-001', 20),
  ('예시-002', 3),
  ('예시-003', 9),
  ('예시-004', 14),
  ('예시-006', 30)
) as v(case_no, days_ago)
where i.case_no = v.case_no
  and i.org_id = (select id from public.organizations where code = 'apil');

-- ② 새 예시 사건
-- 담당자: 어필 실무자 중 관리자(없으면 아무나) 한 명. 일부 사건만 배정해 "미배정"도 남긴다.
with me as (
  select p.id
  from public.profiles p
  where p.role = 'staff' and p.org_id = (select id from public.organizations where code = 'apil')
  order by p.is_admin desc, p.id
  limit 1
), org as (
  select id from public.organizations where code = 'apil'
)
insert into public.intakes (case_no, received_at, source, language, raw_text, status, is_detained, assignee_id, org_id)
select v.case_no, current_date - v.days_ago, v.source, v.language, v.raw_text, v.status, v.is_detained,
       case when v.assign then (select id from me) end, (select id from org)
from (values
  ('예시-007', 1, 'mail', '한국어',
   E'안녕하세요. A국에서 온 사람입니다. 정부를 비판하는 글을 올린 뒤 신분이 알려져 집으로 사람들이 찾아왔습니다.\n지금은 친구 집에 머물고 있고 비자가 곧 끝납니다. 어디서부터 해야 하는지 알려 주세요.',
   'new', false, false),
  ('예시-008', 5, 'form', '영어',
   E'[Intake form]\nCountry: C\nReason: My family belongs to a religious minority. Our place of worship was burned and we received threats.\nWhen did you leave your country: last winter\nWhat do you need: Information about how to apply for refugee status.',
   'new', false, false),
  ('예시-009', 12, 'form', '한국어',
   E'[인테이크 폼]\n출신 국가: B국\n떠난 시기: 작년 가을\n사유: 전쟁으로 마을이 폐허가 되었고 가족과 헤어졌습니다.\n필요한 도움: 면담 준비, 서류 정리.\n서류: 여권 사본, 가족관계 증명서(번역본 없음)',
   'reviewing', false, true),
  ('예시-010', 19, 'mail', '영어',
   E'Hello. I applied last month and received a letter asking for more documents.\nI do not understand which documents are needed. The letter mentions a date but I cannot read it clearly.\nPlease help me understand what to send. I am from country A.',
   'needs_info', false, false),
  ('예시-011', 26, 'form', '프랑스어',
   E'[Formulaire]\nPays: C\nMotif: Une tempête a détruit notre région et le gouvernement n''a apporté aucune aide aux habitants de notre communauté.\nSituation actuelle: Je vis dans un logement temporaire, première audience le mois prochain.\nBesoin: Accompagnement pour l''audience.',
   'in_progress', false, true),
  ('예시-012', 38, 'other', '한국어',
   E'전화 상담 기록을 옮겨 적음.\n신청자는 B국 출신으로, 소수 정당 활동으로 체포된 적이 있다고 함. 출국 후 가족이 조사를 받았다고 함.\n입국 시기는 재작년, 1차 면담은 이미 마쳤고 결과를 기다리는 중.',
   'reviewing', false, true)
) as v(case_no, days_ago, source, language, raw_text, status, is_detained, assign)
on conflict (org_id, case_no) do nothing;

-- 정리 항목(국가·사유·발생 연도) — 있어야 목록과 대시보드의 국가·사유 분포가 채워진다
insert into public.intake_tags (intake_id, country, reason, occurred_year, tagged_by)
select i.id, t.country, t.reason, t.occurred_year, null
from (values
  ('예시-007', 'A국', 'political', 2026),
  ('예시-008', 'C국', 'religion',  2025),
  ('예시-009', 'B국', 'war',       2025),
  ('예시-010', 'A국', 'other',     2026),
  ('예시-011', 'C국', 'disaster',  2026),
  ('예시-012', 'B국', 'political', 2024)
) as t(case_no, country, reason, occurred_year)
join public.intakes i on i.case_no = t.case_no
  and i.org_id = (select id from public.organizations where code = 'apil')
on conflict (intake_id) do nothing;

-- 보완 요청 하나 더 (예시-010) — "보완 요청" 메뉴가 두 건 보이게. 이미 있으면 넣지 않는다.
insert into public.info_requests (intake_id, items, message, requested_by)
select i.id, array['when', 'documents'], '받으신 안내문에 적힌 날짜와, 제출하신 서류 목록을 알려 주세요.', null
from public.intakes i
where i.case_no = '예시-010'
  and i.org_id = (select id from public.organizations where code = 'apil')
  and not exists (select 1 from public.info_requests r where r.intake_id = i.id);

-- 확인: 12건이 아래처럼 나와야 한다
select i.case_no, i.received_at, i.status, i.is_detained, (i.assignee_id is not null) as assigned, t.country, t.reason
from public.intakes i
left join public.intake_tags t on t.intake_id = i.id
where i.case_no like '예시-%'
order by i.case_no;
