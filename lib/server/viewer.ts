// 페이지(서버 컴포넌트)에서 지금 요청의 초대 코드 세션을 확인한다. API의 requireInvite와 같은 판정(서명·만료·폐기)이다.
// 관리자(v3.5)는 그 코드의 admin && !revoked(requireAdmin과 같다).
import "server-only";
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/lib/config";
import { routeConfig } from "./env";
import { sessionInvite } from "./handlers/invite";
import { getRepo, NotReadyError } from "./repo";

/** 유효한 세션의 초대 코드. 없거나 DB가 준비되지 않았으면(프로덕션에 키 없음) null로 보고 초대 코드 화면을 보여 준다 */
export async function currentViewer(): Promise<{ inviteId: string; admin: boolean } | null> {
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!value) return null;
  let repo;
  try {
    repo = getRepo();
  } catch (error) {
    if (error instanceof NotReadyError) return null;
    throw error;
  }
  const req = new Request("http://localhost/", { headers: { cookie: `${SESSION_COOKIE}=${value}` } });
  const invite = await sessionInvite(req, { repo, secrets: routeConfig().secrets, now: () => Date.now() });
  return invite ? { inviteId: invite.id, admin: invite.admin } : null;
}

/** 유효한 세션이면 true */
export async function hasInvite(): Promise<boolean> {
  return (await currentViewer()) !== null;
}
