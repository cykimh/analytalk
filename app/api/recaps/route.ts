import { handleCreateRecap } from "@/lib/server/handlers/recaps";
import { respond } from "@/lib/server/route";

// AI 없이 연말결산만 저장 {stats} → 201 {id}(새 결산) · 200 {id}(같은 결산) · 400 · 429 {reason: recap_limit}
export async function POST(request: Request) {
  return respond(request, handleCreateRecap);
}
