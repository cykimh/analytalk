import { handleRevokeInvite } from "@/lib/server/handlers/admin";
import { respond } from "@/lib/server/route";

type Context = { params: Promise<{ id: string }> };

// 관리자: 초대 코드 폐기 → {invites}. 지금 쓰는 관리자 코드는 409
export async function DELETE(request: Request, { params }: Context) {
  const { id } = await params;
  return respond(request, (req, deps) => handleRevokeInvite(req, deps, id));
}
