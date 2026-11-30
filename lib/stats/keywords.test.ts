import { describe, expect, it } from "vitest";
import { KEYWORD_RULES, type MonthWordStat, monthlyKeywords } from "./keywords";

const w = (n: number, ...senders: string[]): MonthWordStat => ({ n, senders: new Set(senders) });
const month = (o: Record<string, MonthWordStat>) => new Map(Object.entries(o));

describe("월별 키워드 연대기(v3.3)", () => {
  it("기준값을 상수로 고정한다", () => {
    expect(KEYWORD_RULES).toEqual({ maxMonths: 60, minCount: 5, minLift: 2, minSenders: 2 });
  });

  it("달마다 lift가 가장 큰 단어 하나(그 달 횟수 5 이상·lift 2 이상·보낸 사람 2명 이상)", () => {
    const months = new Map([
      ["2024-06", month({ 대전: w(14, "a", "b"), 치킨: w(30, "a", "b"), 혼자: w(9, "a") })],
      ["2024-07", month({ 치킨: w(30, "a", "b"), 가끔: w(4, "a", "b") })], // 치킨은 평소만큼이라 lift 낮음, 가끔은 5번 미만
    ]);
    const totals = new Map([["대전", 14], ["치킨", 300], ["혼자", 9], ["가끔", 4]]);
    expect(monthlyKeywords(months, totals, new Set())).toEqual([{ month: "2024-06", word: "대전", count: 14 }]);
  });

  it("멤버 이름·호칭(skip)은 키워드가 되지 않는다. lift가 가장 큰 것", () => {
    const months = new Map([["2024-06", month({ 차니: w(20, "a", "b"), 대전: w(10, "a", "b"), 부산: w(20, "a", "b") })]]);
    const totals = new Map([["차니", 70], ["대전", 100], ["부산", 80], ["평소", 1000]]);
    expect(monthlyKeywords(months, totals, new Set(["차니"]))).toEqual([{ month: "2024-06", word: "부산", count: 20 }]);
    expect(monthlyKeywords(months, totals, new Set())[0].word).toBe("차니");
  });

  it("최근 60달까지(v3.3: 분석 기간 5년과 같다), 달 순서", () => {
    const months = new Map<string, Map<string, MonthWordStat>>();
    const totals = new Map([["키워드", 10 * 66]]);
    for (let i = 0; i < 66; i++) months.set(`${2020 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`, month({ 키워드: w(10, "a", "b"), 그외: w(10, "a", "b") }));
    totals.set("그외", 100_000);
    const out = monthlyKeywords(months, totals, new Set());
    expect(out).toHaveLength(60);
    expect(out[0].month).toBe("2020-07");
    expect(out[59].month).toBe("2025-06");
  });
});
