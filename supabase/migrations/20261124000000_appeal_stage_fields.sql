-- 정리 항목에 절차 단계·최초 결과 통지일·체류자격·체류 만료일을 더한다 (ADR-051).
-- 어필 설문(2026-11-18): 어필은 공항 사건을 빼면 이의신청 이후 단계의 사건만 맡아서,
-- "언제·어디서·누가" 같은 육하원칙보다 절차 단계·통지일·체류자격이 중요하다.
--
-- 기존 데이터는 그대로다(새 칸은 모두 비워 둘 수 있다). 원문(raw_text)은 건드리지 않는다.
-- 실행: Supabase SQL Editor에서 이 파일을 통째로 실행. 앱은 이 칸이 없어도 동작하지만(새 칸만 비어 보임),
--       새 칸을 저장하려면 먼저 실행해야 한다.

alter table public.intake_tags
  add column procedure_stage text
    check (procedure_stage in ('initial', 'appeal', 'suit', 'reapply', 'other')),  -- 최초 난민신청 / 이의신청 / 불인정결정취소소송 / 난민 재신청 / 기타
  add column decision_notified_on date,                                             -- 최초 난민신청 결과를 통지받은 날 (이의신청 기한 계산에 쓴다)
  add column residence_status text check (char_length(residence_status) <= 60),     -- 체류자격 (예: G-1, 불법체류)
  add column residence_expires_on date;                                             -- 체류 기간 만료일

-- 정리 항목을 고칠 수 있는 사람(staff)만 — 기존 intake_tags UPDATE 정책(자기 단체 사건)이 그대로 적용된다
grant update (procedure_stage, decision_notified_on, residence_status, residence_expires_on) on public.intake_tags to authenticated;
