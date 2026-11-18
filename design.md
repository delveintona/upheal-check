# design.md — Application Design

## 1. 기술 스택 (임시안, 카카오 멘토 가이드 수령 후 확정)
- 프론트: Next.js (App Router) + TypeScript + Tailwind
- 백엔드/DB: Supabase Postgres (프로젝트 `upheal`) + Next.js Route Handlers. 외부 AI API 사용 금지.
- 인증: Supabase Auth (이메일+비밀번호), 역할(role) 기반 (staff / applicant / pending / rejected). MVP는 staff만. 실무자는 단체(org)에 속하고, 단체의 관리자는 `is_admin`으로 표시한다 (ADR-041).
- 배포: Vercel https://u-pheal1.vercel.app. 실데이터는 합의 전까지 클라우드에 올리지 않음 (가상·완전 비식별 데이터만).

## 2. 아키텍처 원칙
1. 원문(raw)은 불변. 수정 API를 만들지 않는다.
2. 정리 항목(태그)은 별도 테이블에 저장하고 원문과 UI에서도 분리해 표시.
3. 외부 호출은 Supabase만. 외부 AI 호출 없음. 클라우드에는 가상·비식별 데이터만.
4. 요약·번역·판단 로직 금지. 규칙 기반 분류만.

## 3. 데이터 모델
- **organizations**: id, code(짧은 코드 — 드라이브 키 이름에 씀), name, created_at. 추가·수정은 SQL Editor에서만 (ADR-041)
- **profiles**: id(= auth.users.id), name, role(staff|applicant|pending|rejected), org_id(실무자·승인 대기는 필수), is_admin(실무자만), created_at  (인증은 Supabase Auth)
- **intakes**: id, org_id(소속 단체 — 저장하는 사람의 단체로 들어가고 바꿀 수 없음), case_no(예: 예시-001, 단체 안에서만 겹치지 않음), received_at, source(mail|form|other), language, raw_text(불변), raw_attachments(JSON 파일경로), status(new|reviewing|needs_info|in_progress|closed), assignee_id, is_detained(bool, 규칙 기반 표시), created_at
- **intake_tags**: id, intake_id, country, reason(war|disaster|political|religion|other), occurred_year(발생 연도, 비울 수 있음), extra(JSON — `documents`: 함께 낸 서류 키 배열), tagged_by, tagged_at
- **status_history**: id, intake_id, from_status, to_status, changed_by, changed_at
- **shared_cases** (공유 DB, ADR-041): id, org_id(올린 단체), country, occurred_year, reason, registered_on(날짜까지만). 사건을 가리키는 값(사건 id·접수번호·등록한 사람)은 두지 않는다
- **shared_case_sources**: shared_case_id, org_id, intake_id(직접 적은 건은 null, 한 사건은 한 번만), registered_by, registered_at — 올린 단체만 본다
- **share_requests** (정보 공유 요청): id, shared_case_id, from_org, to_org, message, requested_by, requested_at, status(open|accepted|declined), reply, answered_by, answered_at. 같은 건에 같은 단체가 열어 둔 요청은 하나
- **org_drive_folders**: org_id, folder_id, set_by, set_at — 단체의 구글 드라이브 폴더 ID. 구글 키는 DB에 두지 않는다(Edge Function Secrets)
- **app_settings**: applicant_portal_enabled, applicant_org_id(신청자 포털로 들어온 건이 갈 단체)
- DB 함수(security definer)로만 하는 일 — 표에 직접 쓰는 권한은 없다: `decide_staff_request`(가입 승인·거절), `register_shared_case`·`withdraw_shared_case`, `request_share`·`answer_share_request`, `set_drive_folder`
- 트리거: 원문 불변(`prevent_raw_change` — raw_text·raw_attachments·case_no·applicant_id·org_id), 배정 권한(`guard_assignment`), 가입 시 프로필 생성(`handle_new_user` — 고른 단체가 있으면 pending, 없으면 applicant)

## 4. UI/UX
- 톤: 화려하지 않은 LMS·ERP. 좌측 짙은 남색 고정 메뉴(#1f2a37) + 회색 바탕(gray-100) 위 흰 카드(shadow-sm), 포인트 1색(#2f5d8a). 참고 시안 upheal-test1 (ADR-013).
- 화면:
  0. **공개 머리글(상단 고정)**: 로고(APRO) | 기능 · 함께하는 곳 · About | 로그인. 단체 검색은 단체 목록 화면 안에 (ADR-040, 예전 구성은 ADR-017·035)
  0. **첫 화면(로그인 전)**: 실무자용 서비스 소개 — 한 문장 소개 + 세 원칙 + 실무자 로그인, 핵심 기능 3가지, "함께하는 곳"(유관기관 3 + 활동 소개) 섹션, 맨 아래 신청자 안내 한 줄 (ADR-040, 예전 구성은 ADR-011·035)
  1. 로그인 — 첫 화면 오른쪽 카드로 합침, `/login`도 첫 화면 (ADR-014)
  2. **접수 현황(대시보드)**: 상단 요약 카드(신규/검토 중/보완 요청/진행 중/구금) + 현황 그래프 캐러셀(주별 접수·사유별·국가별·언어별·담당자별, 막대 클릭 시 유사 사건으로 이동) + 목록(접수번호·접수일·국가·사유·언어·상태). 조건 필터는 유사 사건 화면에만 둔다 (ADR-010)
  3. **현재 사건**(구 유사 사건, /similar)·**과거 사건**(구 사건 검색, /search): 같은 화면 — 검색어·국가·사유·상태(종결 포함)·미배정·서류(필수 아님, 기본 접힘)·접수일 필터 + 정렬(오래된·최근·최근 조회) + 국가·사유 묶음 (ADR-015·016). 다른 페이지로 가는 링크는 우클릭 메뉴(링크 복사·새 탭)
  4. **사건 상세**: 좌=원문 그대로, 우=정리 항목(태그·상태·담당자). 둘을 섞지 않음
  5. 보완 요청 / 설정 — 설정에 권한(관리자·실무자)·소속 단체, 구글 드라이브 폴더 연결, 관리자용 가입 신청 승인·거절 (ADR-041)
  6. **실무자 가입 신청**(/join, 공개): 이름·이메일·비밀번호·소속 단체 → 승인 대기. 승인 대기·거절 계정은 안내 화면(/pending)만 본다 (ADR-041)
  7. **공유 DB**(/shared): 단체들이 등록한 국가·발생 연도·사유 목록, 등록(우리 사건에서 불러오기)·내리기, 정보 공유 요청, 받은 요청(관리자가 수락·거절 + 답)·보낸 요청 (ADR-041)
  - 사건 상세의 담당자 칸: 관리자는 같은 단체 실무자 전체, 실무자는 미배정/나만, 남이 맡은 사건은 잠금 (ADR-041)
- 반응형: 데스크톱 우선 (실무자 PC 사용).

## 5. 인테이크 통합 (수집 정리)
- 입력: 기존 인테이크 폼 응답(CSV/JSON 등), 메일 본문. MVP는 예시 5~6건 수동 업로드/시드.
- 정규화: 공통 필드 매핑 → intakes 레코드 생성. 태깅은 정해진 항목 선택(수동 또는 규칙 기반 제안).

## 5-1. RLS 정책 (필수)
- 모든 public 테이블 `ENABLE ROW LEVEL SECURITY`
- intakes / intake_tags / status_history / info_requests: 실무자(role=staff)이면서 **자기 단체(org_id = my_org())의 사건**일 때만 (ADR-041). 승인 대기·거절 계정은 아무것도 읽지 못한다
- intakes.raw_text: UPDATE·DELETE 정책 없음 (원문 불변을 DB에서 강제). 필요하면 트리거로 raw_text 변경 차단
- intake_tags / status 변경: staff만 UPDATE
- profiles: 본인 행 + 같은 단체 사람(담당자 이름, 승인 대기 목록) SELECT. INSERT·UPDATE 정책 없음 — 역할은 DB 함수로만 바뀐다
- 배정: 담당자는 같은 단체 실무자여야 하고, 남의 배정은 관리자만 바꾼다. 실무자는 미배정 사건을 맡거나 자기 배정을 풀기만 (트리거)
- organizations: 누구나 SELECT(이름은 공개 정보, 가입 신청 화면이 읽음). 쓰기 권한 없음
- shared_cases: 승인된 실무자면 어느 단체든 SELECT. shared_case_sources·org_drive_folders: 자기 단체 행만. share_requests: 보낸 단체와 받은 단체만. 모두 쓰기는 DB 함수로만
- 비로그인(anon)은 organizations·app_settings 읽기 말고는 모든 테이블 접근 거부

## 6. API (MVP)
- 로그인: Supabase Auth 사용 (별도 API 없음)
- GET /api/intakes?country=&reason=&status=&from=&to=&detained=&unassigned=&doc=&q=
- GET /api/intakes/:id
- POST /api/intakes (통합 업로드)
- PATCH /api/intakes/:id/tags (country, reason, occurred_year?, documents?), PATCH /api/intakes/:id/status
- 공유 DB·가입 승인·드라이브 폴더는 API 없이 Server Action → DB 함수(rpc)
- 원문 수정/삭제 API 없음.
