# 아프로(APRO) — 관계자 대시보드

난민 법률지원 단체(공익법센터 어필) 실무자가, 제각각 들어오는 인테이크를 같은 항목으로 정리해
한 화면에서 현황을 보고 비슷한 사건끼리 묶어 볼 수 있는 실무형 웹 대시보드입니다.

카카오 테크 포 임팩트 프로젝트 · 고려대학교 세종캠퍼스 Upheal팀

**배포 주소: https://u-pheal1.vercel.app** (main 푸시 시 Vercel 자동 배포 · 가상 데이터만). 예전 참고 사이트 upheal2.vercel.app과는 다른 앱입니다.

## 왜 만드는가

공익법센터 어필은 매년 200~300건의 조력 요청을 메일과 여러 형식의 폼으로 받습니다.
형식이 제각각이라 정리에 실무자 시간이 많이 들고, 요청 한 건의 결정까지 2~4주가 걸립니다.
구금된 긴급 신청자도 같은 대기열에 섞여 있습니다.

그래서 질문을 "어떻게 더 데려올까"에서 **"어떻게 더 처리할까"**로 바꿨습니다.
실무자의 시간이 곧 도울 수 있는 사람의 수입니다.

이 프로젝트는 **판단이 필요 없는데 시간을 잡아먹는 일만** 줄입니다 — 형식 통일, 분류, 현황 파악.

## 핵심 기능 (MVP)

1. **인테이크 통합** — 메일·기존 폼 등 여러 형식을 같은 항목 구조로 정리해 저장
2. **인테이크 대시보드** — 접수 건수, 처리 단계(신규·검토 중·보완 요청·진행 중·종결), 담당자를 한 화면에서
3. **현재 사건·과거 사건 묶어 보기** — 검색어·국가·사유(전쟁·재난·정치·종교 등)·상태·접수 시기·서류 다중 필터, 정렬
4. **사건 상세·원문 보기** — 원문은 그대로, 정리된 항목은 옆에 따로. 원문과 정리본을 섞지 않음

## 설계 원칙 (타협하지 않는 것)

- **원문 보존**: 원문(`raw_text`)은 한 글자도 바꾸지 않습니다. 수정·삭제 API를 만들지 않고, DB에서도 차단합니다.
  법정에서는 진술 한 줄이 증거입니다.
- **AI 요약·번역 없음**: 요약은 무엇을 뺄지 고르는 판단이고, 번역문은 본인의 진술이 아닙니다. 판단은 변호사의 몫.
  시스템은 분류와 표시만 합니다.
- **외부 AI API 금지**: 인테이크에는 노출 시 생명이 위험할 수 있는 정보가 담깁니다. 외부로 보내지 않습니다.
- **가상·비식별 데이터만**: 클라우드(Supabase)에는 가상·완전 비식별 데이터만 투입합니다.
  어필의 실제 인테이크는 어필·멘토 합의 또는 내부 호스팅 이전 전까지 넣지 않습니다.
- **낮은 도입 장벽**: 화려하지 않은 LMS·ERP 스타일. 새 도구를 배울 시간이 없는 실무자를 위해.

자세한 근거는 [adr.md](adr.md), [cps.md](cps.md) 참조.

## 기술 스택

| 영역 | 선택 |
|---|---|
| 프론트엔드 | Next.js (App Router) + TypeScript + Tailwind CSS |
| 백엔드 | Next.js Route Handlers + Supabase 클라이언트 |
| DB | Supabase Postgres 17 (ap-northeast-1) |
| 인증 | Supabase Auth (이메일+비밀번호), 역할은 `profiles` 테이블 |
| 배포 | Vercel — https://u-pheal1.vercel.app (빌드 명령은 기본 `npm run build` 그대로: prebuild가 글자 인식 엔진 파일을 복사) |

모든 테이블에 RLS 필수. `service_role` 키는 서버 전용이며 저장소에 커밋하지 않습니다.

## 시작하기

### 사전 요구사항

- Node.js 20 이상 (개발 환경: 24 LTS)
- Supabase 프로젝트 `upheal` 접근 권한

### 설치

```bash
git clone https://github.com/ULJSW/UPheal1.git
cd UPheal1
npm install
```

### 환경 변수

`.env.example`을 복사해 `.env.local`을 만들고 Supabase 대시보드(Project Settings → API)의 값을 채웁니다.

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
```

두 값은 공개되어도 되는 값입니다(접근 통제는 RLS가 담당). **이 앱은 service_role 키를 사용하지 않습니다** — 어디에도 넣지 마세요.

### Supabase 설정 (최초 1회)

Supabase 대시보드 → SQL Editor에서 순서대로 실행합니다.

1. `supabase/migrations/20261016000000_init.sql` — 테이블, RLS, 원문 불변 트리거
2. `supabase/migrations/20261016010000_phase3.sql` — 보완 요청, 신청자 포털(기본 꺼짐)
3. `supabase/migrations/20261016020000_closed_status.sql` — 처리 단계 "종결" 추가
4. `supabase/seed.sql` — 가상 인테이크 6건 (실데이터 아님)
5. Authentication → Users에서 실무자 계정 생성 후, staff로 승격:

```sql
update public.profiles
set role = 'staff', name = '홍길동'
where id = (select id from auth.users where email = 'staff@example.org');
```

신규 가입자는 기본적으로 `applicant`이며 대시보드에 접근할 수 없습니다.

6. (선택) 보안 점검 — `supabase/tests/rls_check.sql`, `supabase/tests/rls_check_phase3.sql`을 실행해 결과가 모두 `PASS`인지 확인합니다.

### 신청자 포털 스위치

신청자(난민) 가입·작성·제출 기능은 **기본으로 꺼져 있습니다**. 신청자가 쓰는 내용은 실제 개인정보이므로, 어필·멘토와 실데이터 투입을 합의하기 전에는 켜지 않습니다 (ADR-005, ADR-008).

```sql
-- 켜기 (합의 후에만)
update public.app_settings set applicant_portal_enabled = true;
-- 끄기
update public.app_settings set applicant_portal_enabled = false;
```

꺼져 있으면 화면뿐 아니라 DB가 가입 후 저장·제출·답변을 거부합니다.

### 실행

```bash
npm run dev
```

http://localhost:3000 → 로그인 → 접수 현황

### 인테이크 업로드 (API)

로그인한 staff 세션으로 `POST /api/intakes`에 JSON을 보냅니다. 단건, 배열, `{ "intakes": [...] }` 모두 가능합니다.

```json
{
  "case_no": "예시-007",
  "received_at": "2026-10-15",
  "source": "mail",
  "language": "영어",
  "raw_text": "받은 원문 그대로",
  "country": "A국",
  "reason": "war"
}
```

`raw_text`는 공백 하나도 바꾸지 않고 저장되며, 이후 수정·삭제할 수 없습니다.

## 문서

이 저장소는 문서 기반으로 개발합니다. 작업 전 아래 순서로 읽습니다.

| 문서 | 내용 |
|---|---|
| [AGENTS.md](AGENTS.md) | Next.js 16 에이전트 규칙 (자동 생성) |
| [CLAUDE.md](CLAUDE.md) | 작업 규칙 · 절대 원칙 (루트 앵커) |
| [brd.md](brd.md) | 한 줄 정의, 타겟, 핵심 문제, MVP 기능, 범위 밖 |
| [cps.md](cps.md) | 맥락 · 문제 · 해결 방향, 방어 논리 |
| [design.md](design.md) | 아키텍처, 데이터 모델, RLS 정책, API, UI/UX |
| [plan.md](plan.md) | Phase별 구현 계획 |
| [todo.md](todo.md) | 작업 체크리스트 |
| [test.md](test.md) | 테스트 시나리오 (기능 · 엣지 · 유저 플로우) |
| [stack.md](stack.md) | 기술 스택 레퍼런스 |
| [adr.md](adr.md) | 주요 설계 결정 기록 |
| [log.md](log.md) | 개발 로그 |

## 진행 상황

- **Phase 1 — 기반** ✅: 프로젝트 셋업, 스키마 + RLS, staff 로그인, 접수 현황, 사건 상세
- **Phase 2 — 유사 사건** ✅: 다중 필터, 유사 사건 화면, 정리 항목·상태 편집과 이력, 긴급(구금) 표시
- **Phase 3 — 보완·신청자** ✅: 보완 요청 이력, 사건 검색, 설정, 신청자 가입·통일 인테이크 폼·첨삭형 피드백·제출 현황 (포털은 기본 꺼짐)
- **보류 (자료 수령 후)**: 카카오 멘토 가이드 반영, 실데이터 투입 합의, 어필 실사용 피드백 반영
- **필요 시 결정**: 현장 방문·실무자 인터뷰

상세 체크리스트는 [todo.md](todo.md) 참조.

## 화면

| 경로 | 대상 | 내용 |
|---|---|---|
| `/dashboard` | 관계자 | 접수 현황 — 단계별 카드, 다중 필터, 목록 (구금 건 맨 위) |
| `/similar` | 관계자 | 유사 사건 — 국가×사유 묶음 |
| `/search` | 관계자 | 사건 검색 — 접수번호·언어·원문 |
| `/needs-info` | 관계자 | 보완 요청 — 진행 중 요청, 답변 도착 건 우선 |
| `/intakes/:id` | 관계자 | 사건 상세 — 원문 / 정리 항목·진행 상태·보완 요청·이력 |
| `/settings` | 관계자 | 내 계정(권한·소속 단체), 구글 드라이브 폴더 연결, 관리자용 가입 신청 승인·거절, 신청자 포털 상태, 데이터 원칙 |
| `/shared` | 관계자 | 공유 DB — 단체들이 등록한 국가·발생 연도·사유, 등록·내리기, 정보 공유 요청과 답 (ADR-041) |
| `/report` | 관계자 | 보고서·후원 신청용 통계 한 장 — 우리 단체 사건의 건수만, 인쇄·PDF 저장 (ADR-048) |
| `/join`, `/pending` | 실무자 가입 | 단체를 골라 가입 신청 → 단체 관리자가 승인하기 전에는 안내 화면만 (ADR-041) |
| `/signup`, `/apply` | 신청자 | 가입, 조력 요청 작성(빈칸 표시), 제출 현황, 보완 답변 — **포털 스위치가 켜졌을 때만** |

## 범위 밖

AI 요약·번역·실시간 통역, 조력 여부 자동 결정, COI 검색·추천, 의견서 초안 틀, 모바일 앱, 결제.

## 파트너

- **공익법센터 어필** — 이일 대표님
- **기술 자문** — 카카오 멘토님 (메일·폼 수집 정리)
