import { SiteHeader } from "@/components/site-header";
import { signOut } from "../actions";
import { LogoutButton } from "@/components/pwa";

export default function ForbiddenPage() {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="flex justify-center px-4 py-12">
        <div className="w-full max-w-sm rounded bg-white p-8 shadow-sm">
          <h1 className="text-lg font-bold text-gray-900">접근 권한이 없습니다</h1>
          <p className="mb-6 mt-2 text-sm text-gray-600">
            관계자 계정만 대시보드를 볼 수 있습니다. 권한이 필요하면 관리자에게 문의하세요.
          </p>
          <form action={signOut}>
            <LogoutButton className="rounded border border-gray-300 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50" />
          </form>
        </div>
      </main>
    </div>
  );
}
