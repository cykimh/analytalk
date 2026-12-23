import { handleRecapLink } from "@/lib/server/handlers/shares";
import { respond } from "@/lib/server/route";

// 결산만 보이는 링크 {id, token} → {url}. token은 지금 공유 중인 링크의 원문 토큰(그 브라우저가 갖고 있다)
export async function POST(request: Request) {
  return respond(request, handleRecapLink);
}
