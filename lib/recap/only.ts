// v4.3 연말결산만 만들기(2026-12-22 사용자: "AI 리포트 없이도 결산 링크로 공유되게 해줘. 방종류와 말투대신에 그냥 결산만하고싶어").
// 초대 코드로 들어온 사람이 이름 정리 다음에 바로 결산을 저장하고 링크로 보낸다. AI를 부르지 않아 원가·월 한도에 세지 않는다.
// 서버로는 결산 화면이 쓰는 이름·횟수·날짜만 간다. 대화에서 나온 말(자주 쓰는 단어·호칭·월별 키워드)은 여기서 빼고, 서버도 받지 않는다(lib/payload/validate의 validateRecapStats)
import type { ChatMessage } from "@/lib/parse/parse";
import { filterYear } from "@/lib/payload/period";
import { type ChatStats, computeStats, yearOnlyOf } from "@/lib/stats/compute";
import { buildRecap } from "./build";

/**
 * 결산 화면이 쓰는 이름·횟수·날짜만 남긴다. 대화에서 나온 말이 든 칸은 빼고, 달마다의 값은 그해 사람별 메시지 수만 둔다.
 * 이 통계로 만든 결산(buildRecap)은 전체 통계로 만든 것과 같다
 */
export function numbersOnly(all: ChatStats, year: number): ChatStats {
  const stats: ChatStats = { ...all, addressTerms: {}, crossed: [] };
  for (const key of ["habits", "unanswered", "topWords", "nicknames", "monthKeywords"] as const) delete stats[key];
  stats.monthly = Object.fromEntries(
    Object.entries(all.monthly)
      .filter(([month]) => month.startsWith(`${year}-`))
      .map(([month, m]) => [month, { count: m.count, replyMedianMs: {}, replyP75Ms: {}, questionRate: {}, avgLen: {} }]),
  );
  return stats;
}

/** 결산만 저장할 통계. 결산 철이 아니거나 그해 메시지·사람이 모자라면 null. 여러 해가 든 대화는 그해만 센 통계(yearOnly)도 싣는다 */
export function recapStats(messages: ChatMessage[], hiddenNames: readonly string[]): ChatStats | null {
  const all = computeStats(messages, { hiddenNames });
  const recap = buildRecap(all);
  if (!recap) return null;
  const { year } = recap;
  const stats = numbersOnly(all, year);
  if (Object.keys(all.dailyCounts).every((day) => day.startsWith(`${year}-`))) return stats;
  return { ...stats, yearOnly: yearOnlyOf(computeStats(filterYear(messages, year), { hiddenNames }), year) };
}
