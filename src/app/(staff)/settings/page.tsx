import { PageLoading } from "@/components/page-loading";
import { Suspense } from "react";
import { requireStaff } from "@/lib/dal";
import { portalEnabled } from "@/lib/applicant";
import { InstallApp } from "@/components/pwa";
import { getDriveSettings, listStaffRequests } from "@/lib/organizations";
import { DriveFolderForm, StaffRequestList } from "./admin-panels";
import { DriveLink } from "./drive-link";

export default function SettingsPage({ searchParams }: { searchParams: Promise<{ drive?: string }> }) {
  return (
    <div className="space-y-6 p-6">
      <h1 className="text-2xl font-bold text-ink">설정</h1>
      <Suspense fallback={<PageLoading variant="form" />}>
        <SettingsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function SettingsContent({ searchParams }: { searchParams: Promise<{ drive?: string }> }) {
  const user = await requireStaff();
  const { drive: driveStatus } = await searchParams;
  // 가입 신청 목록은 관리자에게만 (ADR-041)
  const [portal, requests, drive] = await Promise.all([
    portalEnabled(),
    user.isAdmin ? listStaffRequests() : null,
    getDriveSettings(user.orgId),
  ]);
  // 함수 Secrets 이름 뒤에 붙는 말 — 단체 코드를 대문자로, 하이픈은 밑줄로 (supabase/functions/intake-import/drive.ts와 같은 규칙)
  const keySuffix = drive.orgCode ? drive.orgCode.toUpperCase().replace(/-/g, "_") : null;

  return (
    <div className="grid max-w-3xl gap-4">
      <Section title="내 계정">
        <Row label="이름" value={user.name} />
        <Row label="이메일" value={user.email ?? "—"} />
        <Row label="권한" value={user.isAdmin ? "관리자" : "실무자"} />
        <Row label="소속 단체" value={user.orgName ?? "—"} />
      </Section>

      {requests && (
        <Section title={`가입 신청${requests.length > 0 ? ` · 승인 대기 ${requests.length}건` : ""}`}>
          <StaffRequestList requests={requests} orgName={user.orgName ?? "우리 단체"} />
        </Section>
      )}

      {/* 단체마다 드라이브를 따로 연결한다 (ADR-041). 폴더 ID만 여기서, 구글 키는 함수 Secrets에만 */}
      <Section title="구글 드라이브">
        <Row
          label="폴더"
          value={
            drive.folderId ? (
              <span className="break-all font-medium text-green-700">연결됨 · {drive.folderId}</span>
            ) : (
              <span className="font-medium text-ink-soft">연결한 폴더 없음</span>
            )
          }
        />
        {user.isAdmin ? (
          <>
            <DriveFolderForm folderId={drive.folderId} />
            <p className="px-4 py-3 text-xs leading-relaxed text-muted">
              구글 키는 이 화면에 넣지 않습니다. 운영 담당자가 파일 읽기 함수의 Secrets에 단체별 서비스 계정을 등록해야 확인 대기에
              드라이브 사건이 보입니다.
              {keySuffix && (
                <>
                  {" "}
                  우리 단체의 이름은 <code className="break-all">GOOGLE_SERVICE_ACCOUNT_EMAIL__{keySuffix}</code>,{" "}
                  <code className="break-all">GOOGLE_PRIVATE_KEY__{keySuffix}</code>입니다.
                </>
              )}
              {drive.orgCode === "apil" && !drive.folderId && " 폴더를 연결하지 않으면 함수에 예전에 넣어 둔 폴더를 그대로 씁니다."}
            </p>
          </>
        ) : (
          <p className="px-4 py-3 text-muted">폴더 연결은 단체 관리자가 바꿉니다.</p>
        )}
      </Section>

      {/* 내 구글 계정 권한으로 올리기 (ADR-071) */}
      <Section title="내 구글 드라이브">
        <DriveLink userId={user.id} status={driveStatus} />
      </Section>

      <Section title="앱으로 설치">
        <InstallApp />
      </Section>

      <Section title="신청자 포털">
        <Row
          label="상태"
          value={
            portal ? (
              <span className="font-medium text-green-700">열림 — 신청자 가입·제출 가능</span>
            ) : (
              <span className="font-medium text-ink-soft">닫힘</span>
            )
          }
        />
        <p className="px-4 py-3 text-muted">
          신청자가 직접 쓰는 내용은 실제 개인정보입니다. 어필과 실제 자료를 다루기로 합의하기 전까지는 닫아
          둡니다. 열고 닫는 것은 관리자만 할 수 있으니, 바꿔야 하면 관리자에게 요청하세요.
        </p>
      </Section>

      <Section title="데이터 원칙">
        <ul className="list-disc space-y-1 py-3 pl-9 pr-4 text-ink-soft">
          <li>원문은 수정·삭제·요약·번역하지 않습니다. 시스템은 분류와 표시만 합니다.</li>
          <li>외부 AI 서비스로 인테이크를 보내지 않습니다.</li>
          <li>합의 전까지는 가상·완전 비식별 데이터만 넣습니다.</li>
          <li>새 실무자는 첫 화면의 가입 신청에서 단체를 골라 신청하고, 그 단체의 관리자가 승인합니다.</li>
          <li>사건은 단체별로 나뉩니다. 다른 단체의 사건은 보이지 않습니다.</li>
        </ul>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-white">
      <header className="border-b border-line px-4 py-3">
        <h2 className="font-medium">{title}</h2>
      </header>
      <div className="divide-y divide-line-soft">{children}</div>
    </section>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex gap-4 px-4 py-2.5">
      <span className="w-20 shrink-0 text-muted">{label}</span>
      <span>{value}</span>
    </div>
  );
}
