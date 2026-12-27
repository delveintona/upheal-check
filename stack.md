# stack.md — Tech Stack Reference
- Frontend: Next.js (App Router), TypeScript, Tailwind CSS
- Backend: Next.js Route Handlers + Supabase 클라이언트
- DB: Supabase Postgres 17 — 프로젝트 `UPheal1` (ref: yxendcmuhrvotvwmhmeg)
- Auth: Supabase Auth (이메일+비밀번호), role은 profiles 테이블
- 보안: 모든 테이블 RLS 필수. service_role 키는 서버 전용, 저장소 커밋 금지
- Deploy: Vercel — https://u-pheal1.vercel.app (main 푸시 시 자동). 빌드 명령은 기본 `npm run build`(prebuild로 /ocr 파일 복사). Edge Function `intake-import`는 Supabase CLI로 따로 배포, `ALLOWED_ORIGINS`에 배포 주소
- 데이터 원칙: 가상·완전 비식별 데이터만 투입. 실데이터는 어필·멘토 합의 또는 내부 호스팅 이전 후
- 외부 AI API: 원문 요약(Supabase Edge Function summarize → Google Gemini 무료 API, 의존성 추가 없음)만 허용 — ADR-061·062. 나머지는 금지
- 확정 대기: 카카오 멘토님의 메일·폼 수집 정리 기술 가이드
