import { PageLoading } from "@/components/page-loading";
import { Suspense } from "react";
import { requireStaff } from "@/lib/dal";
import { ACCEPT, listDrive, type DriveFile } from "@/lib/intake-import";
import { importedDriveIds, listCountries } from "@/lib/intakes";
import { todayInSeoul } from "@/lib/labels";
import { ImportPanel } from "./import-panel";

// 확인 대기 — 구글 드라이브에 새로 들어온 파일을 읽어 분류 제안과 함께 보여 주고, 확인한 건만 인테이크로 저장한다.
// 사이드바 메뉴 "확인 대기"로 들어온다 (ADR-033). 파일 직접 올리기("문서 OCR", ADR-036)도 여기서.
// 스캔본·사진은 실무자 브라우저에서 글자 인식으로 읽는다 (ADR-032) — 그래서 사진 형식도 고를 수 있게 한다.
const PHOTO_ACCEPT = ".png,.jpg,.jpeg,.webp";
export default function ImportPage() {
  return (
    <div className="p-6">
      <h1 className="text-2xl font-bold leading-8">확인 대기</h1>
      <p className="mt-1 text-sm text-muted">
        구글 드라이브에 새로 들어온 인테이크입니다. 원문과 분류 제안을 확인하고 저장한 것만 접수 사건이 됩니다.
      </p>
      <Suspense fallback={<PageLoading className="mt-6" label="드라이브를 확인하는 중" message="구글 드라이브에서 새 사건을 확인하고 있습니다. 시간이 조금 걸리니 잠시만 기다려 주세요." />}>
        <ImportContent />
      </Suspense>
    </div>
  );
}

async function ImportContent() {
  await requireStaff();
  // 글자 인식한 글의 분류 제안은 브라우저에서 만든다 — 이미 쓰는 국가 이름을 함께 넘긴다 (classify.ts는 화면에서도 돈다)
  const countries = listCountries().catch(() => [] as string[]);
  let drive: { files: (DriveFile & { imported: boolean })[] } | { error: string } | null = null;
  let checkedAt = new Date().toISOString(); // 드라이브 목록을 확인한 시각 — 화면의 "마지막 확인" (ADR-036)
  try {
    const list = await listDrive();
    checkedAt = new Date().toISOString();
    if (list.configured) {
      const imported = await importedDriveIds();
      drive = { files: list.files.map((f) => ({ ...f, imported: imported.has(f.id) })) };
    }
  } catch (e) {
    drive = { error: (e as Error).message };
  }
  return (
    <ImportPanel accept={`${ACCEPT},${PHOTO_ACCEPT}`} drive={drive} today={todayInSeoul()} checkedAt={checkedAt} countries={await countries} />
  );
}
