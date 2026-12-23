// AI 결산 장면(v4.5)을 통계 결산(buildRecap)에 붙이고 화면에 필요한 순서·제목을 정한다. 글은 리포트를 쓸 때 AI가 쓰고 검증을 거쳐
// report.recap에 저장된 것이다(lib/llm/recapGuide·validate). 리포트가 없거나(결산만 만들기·무료 체험) v4.5 전 리포트면 붙일 것이 없다
import type { StoredRecap } from "@/lib/llm/schema";
import { type Recap, shortDay } from "./build";

/** 상장은 한 화면에 네 장까지. 넘으면 장면을 나눠 모두에게 보여 준다(상은 많아야 12개라 세 장면) */
export const PRIZES_PER_SCENE = 4;

/** 리포트의 AI 장면을 붙인 결산. 다른 해를 쓴 글(대화를 더 올려 결산 해가 바뀐 경우)은 붙이지 않는다 */
export function withAi<R extends Recap | null>(recap: R, report: { recap?: StoredRecap } | null): R {
  const ai = report?.recap;
  return recap && ai && ai.year === recap.year ? { ...recap, ai } : recap;
}

/** "올해의 사건 TOP 5". 검증에서 빠져 둘 이하로 남으면 순위를 붙이지 않는다 */
export const eventsTitle = (n: number) => (n > 2 ? `올해의 사건 TOP ${n}` : "올해의 사건");

/** 인용한 말의 날짜 "7월 19일" */
export const saidDay = (at: string) => shortDay(at.slice(0, 10));

/** 상장을 장면마다 고르게 나눈다: 다섯이면 셋·둘, 열이면 넷·셋·셋 */
export function prizePages(awards: StoredRecap["awards"]): StoredRecap["awards"][] {
  const pages = Math.ceil(awards.length / PRIZES_PER_SCENE);
  let at = 0;
  return Array.from({ length: pages }, (_, i) => {
    const size = Math.ceil((awards.length - at) / (pages - i));
    return awards.slice(at, (at += size));
  });
}

/** 방 전체 예언이 맨 앞(수정 구슬 속), 그다음이 사람마다 */
export const orderProphecies = (ai: StoredRecap) => [...ai.prophecies].sort((a, b) => Number(b.who === "group") - Number(a.who === "group"));
export const prophecyWho = (who: string, pair: boolean) => (who === "group" ? (pair ? "우리 둘" : "우리 방") : who);
