// 마이그레이션(20261112000000_org_separation.sql)을 임시 Postgres(PGlite)에서 돌려 보는 검사. 가상 데이터만 쓴다.
// 저장소 의존성이 아니다 — 저장소 밖 빈 폴더에서: npm i @electric-sql/pglite@0.2.17 && node <이 파일> <저장소 경로>
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const REPO = process.argv[2];
const read = (p) => readFileSync(`${REPO}/${p}`, "utf8");

const db = new PGlite();
let pass = 0;
let fail = 0;
const ok = (name, cond, extra = "") => {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  → " + extra : ""}`);
};

// Supabase가 미리 갖춰 두는 것 흉내: 역할, auth.users, auth.uid()
await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb not null default '{}'::jsonb
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema public, auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
`);

for (const f of ["20261016000000_init.sql", "20261016010000_phase3.sql", "20261016020000_closed_status.sql"]) {
  await db.exec(read(`supabase/migrations/${f}`));
}
console.log("기존 마이그레이션 3개 적용됨");

const one = async (sql, params) => (await db.query(sql, params)).rows[0];
const newUser = async (email, meta = {}) =>
  (await one("insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id", [email, meta])).id;

// 초안 이전 상태: 어필 실무자 2명 + 가상 사건 2건
const a1 = await newUser("a1@example.test", { name: "가상 관리자" });
const a2 = await newUser("a2@example.test", { name: "가상 실무자" });
await db.query("update public.profiles set role = 'staff' where id in ($1, $2)", [a1, a2]);
await db.exec(`
  insert into public.intakes (case_no, raw_text) values ('예시-001', '가상 원문 1'), ('예시-002', '가상 원문 2');
  insert into public.intake_tags (intake_id, country, reason)
    select id, '가상국', 'political' from public.intakes where case_no = '예시-001';
`);

// ── 초안 적용 ──
try {
  await db.exec(read("supabase/migrations/20261112000000_org_separation.sql"));
  ok("마이그레이션이 오류 없이 끝까지 실행됨", true);
} catch (e) {
  ok("마이그레이션이 오류 없이 끝까지 실행됨", false, e.message);
  process.exit(1);
}

// 로그인한 사용자로 실행 (authenticated 역할 + auth.uid())
async function as(uid, sql, params) {
  await db.exec(`set role authenticated; set request.jwt.claim.sub = '${uid ?? ""}';`);
  try {
    const r = await db.query(sql, params);
    return { rows: r.rows, error: null };
  } catch (e) {
    return { rows: [], error: e.message };
  } finally {
    await db.exec("reset role; reset request.jwt.claim.sub;");
  }
}

const apil = (await one("select id from public.organizations where code = 'apil'")).id;
const back = await one(
  "select (select count(*) from public.profiles where role='staff' and org_id is null)::int s, (select count(*) from public.intakes where org_id is distinct from $1)::int i",
  [apil],
);
ok("기존 실무자·사건이 모두 어필 소속", back.s === 0 && back.i === 0);

await db.query("update public.profiles set is_admin = true where id = $1", [a1]);
const orgB = (await one("insert into public.organizations (code, name) values ('example-b', '예시 단체 B') returning id")).id;

// ── 가입 신청 ──
const b1 = await newUser("b1@example.test", { name: "가상 B 관리자", org_id: orgB });
const b2 = await newUser("b2@example.test", { name: "가상 B 실무자", org_id: orgB });
const a3 = await newUser("a3@example.test", { name: "가상 어필 신청", org_id: apil });
const ap = await newUser("applicant@example.test");
const bogus = await newUser("bogus@example.test", { org_id: "not-a-uuid" });
const roleOf = async (id) => (await one("select role, org_id from public.profiles where id = $1", [id]));
ok("단체를 고른 가입 → 승인 대기", (await roleOf(b1)).role === "pending" && (await roleOf(b1)).org_id === orgB);
ok("단체 없는 가입 → 신청자", (await roleOf(ap)).role === "applicant");
ok("엉터리 단체 값 → 신청자(가입은 막히지 않음)", (await roleOf(bogus)).role === "applicant");

let r = await as(a3, "select count(*)::int n from public.intakes");
ok("승인 대기는 사건을 못 본다", r.rows[0]?.n === 0);
r = await as(a2, "select public.decide_staff_request($1, true)", [a3]);
ok("실무자는 가입 승인 불가", /관리자만/.test(r.error ?? ""), r.error);
r = await as(a1, "select public.decide_staff_request($1, true)", [b2]);
ok("다른 단체 신청은 승인 불가", /승인 대기 중인 신청이 아닙니다/.test(r.error ?? ""), r.error);
r = await as(a1, "select public.decide_staff_request($1, true)", [a3]);
ok("관리자가 자기 단체 신청 승인", !r.error && (await roleOf(a3)).role === "staff", r.error);
r = await as(a3, "update public.profiles set is_admin = true where id = $1", [a3]);
ok("스스로 관리자 되기 불가", !!r.error, r.error);

// 단체 B의 첫 관리자는 SQL로, 두 번째는 그 관리자가 승인
await db.query("update public.profiles set role = 'staff', is_admin = true where id = $1", [b1]);
r = await as(b1, "select public.decide_staff_request($1, true)", [b2]);
ok("단체 B 관리자가 B 신청 승인", !r.error, r.error);

// ── 단체별 분리 ──
r = await as(a2, "select count(*)::int n from public.intakes");
ok("어필 실무자는 어필 사건 2건을 본다", r.rows[0]?.n === 2);
r = await as(b2, "select count(*)::int n from public.intakes");
ok("B 실무자는 어필 사건을 못 본다", r.rows[0]?.n === 0);
r = await as(b2, "select count(*)::int n from public.intake_tags");
ok("B 실무자는 어필 정리 항목을 못 본다", r.rows[0]?.n === 0);
r = await as(b2, "select count(*)::int n from public.profiles");
ok("B 실무자는 B 사람만 본다", r.rows[0]?.n === 2, `n=${r.rows[0]?.n}`);
r = await as(b2, "insert into public.intakes (case_no, raw_text) values ('예시-001', 'B 가상 원문') returning org_id");
ok("B가 저장하면 B 소속 · 같은 접수번호 허용", r.rows[0]?.org_id === orgB, r.error);
r = await as(b2, "insert into public.intakes (case_no, raw_text, org_id) values ('예시-900', 'x', $1)", [apil]);
ok("B가 어필 소속으로 저장 불가", /row-level security/.test(r.error ?? ""), r.error);
r = await as(b2, "insert into public.intakes (case_no, raw_text) values ('예시-001', '중복')");
ok("같은 단체 안 접수번호 중복은 거절", /intakes_org_case_no_key/.test(r.error ?? ""), r.error);

const a001 = (await one("select id from public.intakes where case_no = '예시-001' and org_id = $1", [apil])).id;
const a002 = (await one("select id from public.intakes where case_no = '예시-002' and org_id = $1", [apil])).id;
r = await as(b2, "insert into public.intake_tags (intake_id, country) values ($1, 'x')", [a002]);
ok("B가 어필 사건에 정리 항목 추가 불가", /row-level security/.test(r.error ?? ""), r.error);
r = await as(b2, "insert into public.info_requests (intake_id, items) values ($1, array['when'])", [a002]);
ok("B가 어필 사건에 보완 요청 불가", /row-level security/.test(r.error ?? ""), r.error);
r = await as(b2, "update public.intakes set status = 'closed' where id = $1 returning id", [a002]);
ok("B가 어필 사건 상태 변경 불가(0행)", !r.error && r.rows.length === 0, r.error);
r = await as(a1, "update public.intakes set org_id = $1 where id = $2", [orgB, a002]);
ok("관리자도 사건을 다른 단체로 못 옮긴다", !!r.error, r.error);
r = await as(a2, "update public.intakes set status = 'reviewing' where id = $1 returning id", [a002]);
ok("어필 실무자의 상태 변경은 그대로 됨", r.rows.length === 1, r.error);
r = await as(a2, "select count(*)::int n from public.status_history where intake_id = $1", [a002]);
ok("상태 이력이 남고 보인다", r.rows[0]?.n === 1);

// ── 배정 ──
r = await as(a2, "update public.intakes set assignee_id = $1 where id = $2 returning id", [a2, a001]);
ok("실무자: 미배정 사건 내가 맡기", r.rows.length === 1, r.error);
r = await as(a2, "update public.intakes set assignee_id = $1 where id = $2", [a1, a001]);
ok("실무자: 남에게 배정 불가", /관리자만/.test(r.error ?? ""), r.error);
r = await as(a3, "update public.intakes set assignee_id = $1 where id = $2", [a3, a001]);
ok("실무자: 남이 맡은 사건 가져오기 불가", /관리자만/.test(r.error ?? ""), r.error);
r = await as(a2, "update public.intakes set assignee_id = null where id = $1 returning id", [a001]);
ok("실무자: 내 배정 풀기", r.rows.length === 1, r.error);
r = await as(a1, "update public.intakes set assignee_id = $1 where id = $2 returning id", [a3, a001]);
ok("관리자: 남에게 배정", r.rows.length === 1, r.error);
r = await as(a1, "update public.intakes set assignee_id = $1 where id = $2", [b2, a001]);
ok("관리자: 다른 단체 사람에게 배정 불가", /같은 단체/.test(r.error ?? ""), r.error);
r = await as(a2, "insert into public.intakes (case_no, raw_text, assignee_id) values ('예시-003', 'x', $1)", [a1]);
ok("실무자: 저장하면서 남에게 배정 불가", /관리자만/.test(r.error ?? ""), r.error);

// ── 발생 시기 ──
r = await as(a2, "update public.intake_tags set occurred_year = 2023 where intake_id = $1 returning occurred_year", [a001]);
ok("발생 연도 저장", r.rows[0]?.occurred_year === 2023, r.error);
r = await as(a2, "update public.intake_tags set occurred_year = 1800 where intake_id = $1", [a001]);
ok("말이 안 되는 연도 거절", !!r.error);

// ── 공유 DB ──
r = await as(a2, "select public.register_shared_case('가상국', 'political', 2023, $1) id", [a001]);
const shared = r.rows[0]?.id;
ok("어필 실무자가 사건을 공유 DB에 등록", !!shared, r.error);
r = await as(a2, "select public.register_shared_case('가상국', 'political', 2023, $1) id", [a001]);
ok("같은 사건 두 번 등록 불가", /이미 공유 DB/.test(r.error ?? ""), r.error);
r = await as(b2, "select public.register_shared_case('x', 'war', null, $1) id", [a002]);
ok("남의 단체 사건으로 등록 불가", /우리 단체의 사건이 아닙니다/.test(r.error ?? ""), r.error);
r = await as(b2, "select * from public.shared_cases");
ok(
  "B는 공유 건에서 국가·연도·사유·단체·날짜만 본다",
  r.rows.length === 1 &&
    Object.keys(r.rows[0]).sort().join(",") === "country,id,occurred_year,org_id,reason,registered_on",
  Object.keys(r.rows[0] ?? {}).join(","),
);
r = await as(b2, "select count(*)::int n from public.shared_case_sources");
ok("B는 어느 사건인지(연결표) 못 본다", r.rows[0]?.n === 0);
r = await as(a2, "select intake_id from public.shared_case_sources where shared_case_id = $1", [shared]);
ok("어필은 어느 사건인지 본다", r.rows[0]?.intake_id === a001);
r = await as(ap, "select count(*)::int n from public.shared_cases");
ok("신청자는 공유 DB를 못 본다", r.rows[0]?.n === 0);
r = await as(b2, "insert into public.shared_cases (org_id, country, reason) values ($1, 'x', 'war')", [orgB]);
ok("표에 직접 넣기 불가(함수로만)", /permission denied/.test(r.error ?? ""), r.error);
r = await as(b2, "select public.register_shared_case('가상국 2', 'war', null, null) id");
const sharedB = r.rows[0]?.id;
ok("사건 연결 없이 직접 등록", !!sharedB, r.error);

// ── 공유 요청 ──
r = await as(a2, "select public.request_share($1, '가상 요청') id", [shared]);
ok("자기 단체 건에는 요청 불가", /우리 단체가 올린/.test(r.error ?? ""), r.error);
r = await as(b2, "select public.request_share($1, '가상 요청: 비슷한 사건의 결정문이 있는지') id", [shared]);
const req = r.rows[0]?.id;
ok("B가 어필 건에 공유 요청", !!req, r.error);
r = await as(b2, "select public.request_share($1, '또') id", [shared]);
ok("답을 기다리는 동안 다시 요청 불가", /이미 요청/.test(r.error ?? ""), r.error);
r = await as(a2, "select count(*)::int n from public.share_requests");
ok("받은 단체가 요청을 본다", r.rows[0]?.n === 1);
r = await as(a2, "select public.answer_share_request($1, true, '담당자에게 연락 주세요')", [req]);
ok("실무자는 요청에 답할 수 없다", /관리자만/.test(r.error ?? ""), r.error);
r = await as(b1, "select public.answer_share_request($1, true, 'x')", [req]);
ok("보낸 쪽 관리자가 대신 답할 수 없다", /답할 수 있는 요청이 아닙니다/.test(r.error ?? ""), r.error);
r = await as(a1, "select public.answer_share_request($1, true, '가상 답: 사무국으로 연락 주세요')", [req]);
ok("받은 단체 관리자가 수락", !r.error, r.error);
r = await as(b2, "select status, reply from public.share_requests where id = $1", [req]);
ok("보낸 단체가 답을 본다", r.rows[0]?.status === "accepted");
r = await as(b2, "update public.share_requests set status = 'accepted' where id = $1", [req]);
ok("요청 표 직접 수정 불가", /permission denied/.test(r.error ?? ""), r.error);
r = await as(b2, "select public.withdraw_shared_case($1)", [shared]);
ok("남의 공유 건 내리기 불가", /우리 단체가 올린 건이 아닙니다/.test(r.error ?? ""), r.error);
r = await as(a2, "select public.withdraw_shared_case($1)", [shared]);
const left = await one("select (select count(*) from public.shared_cases where id = $1)::int s, (select count(*) from public.share_requests)::int q", [shared]);
ok("올린 단체가 내리면 요청도 함께 사라진다", !r.error && left.s === 0 && left.q === 0, r.error);

// ── 드라이브 폴더 ──
r = await as(a2, "select public.set_drive_folder('1AbCdEfGhIjKlMnOpQrStUvWxYz012345')");
ok("실무자는 드라이브 폴더 설정 불가", /관리자만/.test(r.error ?? ""), r.error);
r = await as(a1, "select public.set_drive_folder('1AbCdEfGhIjKlMnOpQrStUvWxYz012345')");
ok("관리자가 드라이브 폴더 설정", !r.error, r.error);
r = await as(b1, "select public.set_drive_folder('1AbCdEfGhIjKlMnOpQrStUvWxYz012345')");
ok("다른 단체가 같은 폴더 연결 불가", /이미 연결한 폴더/.test(r.error ?? ""), r.error);
r = await as(b2, "select count(*)::int n from public.org_drive_folders");
ok("B는 어필 폴더 ID를 못 본다", r.rows[0]?.n === 0);
r = await as(a2, "select folder_id from public.org_drive_folders");
ok("어필 실무자는 자기 단체 폴더를 본다", r.rows.length === 1);
r = await as(a1, "select public.set_drive_folder('')");
const folders = await one("select count(*)::int n from public.org_drive_folders");
ok("빈 값이면 연결 끊기", !r.error && folders.n === 0, r.error);

// ── 신청자 포털(켰을 때) ──
await db.exec("update public.app_settings set applicant_portal_enabled = true");
r = await as(ap, "select public.submit_intake($1::jsonb) case_no", [JSON.stringify({ what: "가상 진술", country: "가상국" })]);
const sub = r.rows[0]?.case_no;
const subOrg = sub ? (await one("select org_id from public.intakes where case_no = $1", [sub])).org_id : null;
ok("신청자 제출은 정해 둔 단체(어필)로 들어간다", subOrg === apil, r.error);
r = await as(b2, "select count(*)::int n from public.intakes where applicant_id is not null");
ok("B는 그 제출을 못 본다", r.rows[0]?.n === 0);
r = await as(ap, "select count(*)::int n from public.my_submissions()");
ok("신청자는 자기 제출 현황을 본다", r.rows[0]?.n === 1, r.error);
await db.exec("update public.app_settings set applicant_portal_enabled = false");

// ── 원문 불변은 그대로 ──
r = await as(a1, "update public.intakes set raw_text = 'x' where id = $1", [a001]);
ok("원문 수정 불가(그대로)", !!r.error);
r = await as(a1, "delete from public.intakes where id = $1", [a001]);
ok("사건 삭제 불가(그대로)", !!r.error);

// ── 로그인하지 않은 사람 ──
await db.exec("set role anon");
let anonOrgs = 0;
let anonErr = null;
try {
  anonOrgs = (await db.query("select count(*)::int n from public.organizations")).rows[0].n;
  await db.query("select count(*) from public.shared_cases");
} catch (e) {
  anonErr = e.message;
}
await db.exec("reset role");
ok("비로그인: 단체 이름은 읽고 공유 DB는 거절", anonOrgs === 2 && /permission denied/.test(anonErr ?? ""), anonErr);

const rls = (await db.query("select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity")).rows;
ok("모든 표에 RLS 켜짐", rls.length === 0, rls.map((x) => x.relname).join(","));

console.log(`\n결과: 통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
