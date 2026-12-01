import { handleCreateInvite } from "@/lib/server/handlers/admin";
import { respond } from "@/lib/server/route";

// 관리자: 초대 코드 만들기 {label, monthlyLimit?, unlimited?} → {code(한 번만), invites}
export async function POST(request: Request) {
  return respond(request, handleCreateInvite);
}
