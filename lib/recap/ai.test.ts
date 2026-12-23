import { describe, expect, it } from "vitest";
import { DEMO_RECAP_YEAR, demoReport, demoStats } from "@/lib/demo/report";
import type { StoredRecap } from "@/lib/llm/schema";
import { eventsTitle, orderProphecies, prizePages, prophecyWho, saidDay, withAi } from "./ai";
import { buildRecap } from "./build";
import { deckScenes } from "./deck";

const recap = buildRecap(demoStats, { year: DEMO_RECAP_YEAR })!;
const ai = demoReport.recap!;
const awards = (n: number): StoredRecap["awards"] => Array.from({ length: n }, (_, i) => ({ name: `${i}상`, to: `멤버${i}`, reason: "이유" }));
const scenesWith = (part: Partial<StoredRecap>) => deckScenes({ ...recap, ai: { year: recap.year, events: [], lines: [], awards: [], prophecies: [], ...part } });

describe("AI 결산 장면 붙이기(v4.5)", () => {
  it("같은 해의 글만 붙는다. 리포트가 없거나 예전 리포트면 통계 결산 그대로다", () => {
    expect(recap.ai).toBeNull();
    expect(withAi(recap, demoReport).ai).toBe(ai);
    for (const report of [null, {}, { recap: { ...ai, year: 2024 } }]) expect(withAi(recap, report)).toBe(recap);
    expect(withAi(null, demoReport)).toBeNull();
  });

  it("상장은 한 장면에 넷까지 고르게 나누고 아무도 빠지지 않는다", () => {
    const sizes = (n: number) => prizePages(awards(n)).map((p) => p.length);
    expect([0, 1, 2, 4, 5, 7, 8, 9, 10, 12].map(sizes)).toEqual([[], [1], [2], [4], [3, 2], [4, 3], [4, 4], [3, 3, 3], [4, 3, 3], [4, 4, 4]]);
    expect(prizePages(awards(11)).flat()).toEqual(awards(11));
  });

  it("장면: 재미 순위와 칭호 다음에 사건 → 한마디 → 상, 방 유형 뒤에 예언. AI 상이 있으면 이색 시상식은 빠진다", () => {
    const plain = deckScenes(recap);
    expect(plain).toContain("awards");
    for (const key of ["events", "quote", "prizes", "prophecy"]) expect(plain).not.toContain(key);
    expect(deckScenes(withAi(recap, demoReport)).slice(-8)).toEqual(["titles", "events", "quote", "prizes", "prizes2", "room", "prophecy", "final"]);
    expect(scenesWith({ awards: awards(12) }).filter((k) => k.startsWith("prizes"))).toEqual(["prizes", "prizes2", "prizes3"]);
    // 검증에서 다 빠진 칸은 장면도 없다
    expect(scenesWith({ lines: ai.lines })).toEqual(plain.flatMap((k) => (k === "awards" ? ["quote", k] : [k])));
  });

  it("제목·날짜·예언 순서", () => {
    expect([1, 2, 3, 5].map(eventsTitle)).toEqual(["올해의 사건", "올해의 사건", "올해의 사건 TOP 3", "올해의 사건 TOP 5"]);
    expect(saidDay("2025-07-09T23:58:00+09:00")).toBe("7월 9일");
    const shuffled = { ...ai, prophecies: [...ai.prophecies].reverse() };
    expect(orderProphecies(shuffled).map((x) => x.who)).toEqual(["group", "지훈", "철수", "영희", "민지"]);
    expect([prophecyWho("group", false), prophecyWho("group", true), prophecyWho("민지", false)]).toEqual(["우리 방", "우리 둘", "민지"]);
  });
});
