import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminConsole } from "@/components/admin/AdminConsole";
import { loadAdminView } from "@/lib/server/handlers/admin";
import { getRepo } from "@/lib/server/repo";
import { currentViewer } from "@/lib/server/viewer";

// 검색에 남기지 않는다(next.config의 X-Robots-Tag와 같이)
export const metadata: Metadata = { title: "관리자 · analytalk", robots: { index: false, follow: false } };

// v3.5: 관리자 코드(invites.admin, 폐기 안 됨) 세션만 들어온다. 아니면(세션 없음·일반 코드) 처음 화면으로 보낸다.
// proxy.ts가 서명 없는 요청을 먼저 /로 돌려보내고, 여기서 DB로 관리자·폐기 여부를 본다
export default async function AdminPage() {
  const viewer = await currentViewer();
  if (!viewer?.admin) redirect("/");
  const view = await loadAdminView(getRepo(), viewer.inviteId, Date.now());
  return <AdminConsole initial={view} />;
}
