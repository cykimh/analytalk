import { handleDeleteInvite } from "@/lib/server/handlers/admin";
import { respond } from "@/lib/server/route";

type Context = { params: Promise<{ id: string }> };

// 관리자: 폐기한 초대 코드를 목록에서 지운다 → {invites}(v3.6). 폐기 전이면 409, 없으면 404
export async function DELETE(request: Request, { params }: Context) {
  const { id } = await params;
  return respond(request, (req, deps) => handleDeleteInvite(req, deps, id));
}
