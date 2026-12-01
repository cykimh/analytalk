import { handleUpdateSettings } from "@/lib/server/handlers/admin";
import { respond } from "@/lib/server/route";

// 관리자: 전체 정지·주간 상한·월 예산 {paused?, weeklyCapUsd?, monthlyBudgetUsd?} → {settings}
export async function PATCH(request: Request) {
  return respond(request, handleUpdateSettings);
}
