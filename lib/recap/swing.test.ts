import { describe, expect, it } from "vitest";
import { demoStats } from "@/lib/demo/report";
import { buildRecap } from "./build";
import { downLines, halfSwing, perDayText, upLines } from "./swing";

const half = (counts: Record<string, number>, days = 180) => ({ counts, days });
const order = ["민지", "철수", "영희"];

describe("halfSwing", () => {
  it("떡상은 순위가 오른 사람, 잠수는 하루 평균이 가장 줄어든 사람", () => {
    const s = halfSwing(half({ 민지: 900, 철수: 600, 영희: 300 }), half({ 민지: 270, 철수: 540, 영희: 270 }), order)!;
    expect(s.up).toMatchObject({ name: "철수", ranks: [2, 1] });
    expect(s.up!.shares.map((x) => Math.round(x * 100))).toEqual([33, 50]);
    expect(s.down).toMatchObject({ name: "민지", perDay: [5, 1.5] });
    expect(s.down!.drop).toBeCloseTo(0.7);
    expect(s.rows.map((x) => x.name)).toEqual(["철수", "민지", "영희"]);
    expect(upLines(s.up!)).toEqual(["2위에서 1위로", "메시지 비중 33%에서 50%로"]);
    expect(downLines(s.down!)).toEqual(["말수가 70% 줄었다", "하루 5개에서 1.5개로"]);
  });

  it("하반기가 짧아도 횟수가 아니라 비중과 하루 평균으로 견준다: 똑같이 떠들었으면 없다", () => {
    expect(halfSwing(half({ 민지: 1800, 철수: 900 }), half({ 민지: 600, 철수: 300 }, 60), order)).toBeNull();
  });

  it("상반기에 없던 사람과 하반기에 사라진 사람", () => {
    const s = halfSwing(half({ 민지: 900, 철수: 300 }), half({ 민지: 900, 영희: 600 }), order)!;
    expect(s.up).toMatchObject({ name: "영희", ranks: [null, 2] });
    expect(upLines(s.up!)).toEqual(["하반기에 나타나 바로 2위", "메시지 비중 0%에서 40%로"]);
    expect(s.down).toMatchObject({ name: "철수", ranks: [2, null], drop: 1 });
    expect(downLines(s.down!)).toEqual(["하반기엔 한마디도 없었다", "상반기엔 하루 1.7개씩"]);
    expect(s.rows.map((x) => x.name)).toEqual(["민지", "영희", "철수"]);
  });

  it("순위가 그대로여도 비중이 크게 늘면 떡상, 떡상만 있을 수도 있다", () => {
    const s = halfSwing(half({ 민지: 900, 철수: 100 }), half({ 민지: 900, 철수: 400 }), order)!;
    expect(s.up).toMatchObject({ name: "철수", ranks: [2, 2] });
    expect(upLines(s.up!)[0]).toBe("2위 자리에서 몸집을 키웠다");
    expect(s.down).toBeNull();
  });

  it("한쪽 반기의 기록이 한 달이 안 되거나 메시지가 모자라면 견주지 않는다", () => {
    const [a, b] = [{ 민지: 900, 철수: 100 }, { 민지: 100, 철수: 900 }];
    expect(halfSwing(half(a, 29), half(b), order)).toBeNull();
    expect(halfSwing(half(a), half(b, 29), order)).toBeNull();
    expect(halfSwing(half({ 민지: 60, 철수: 39 }), half(b), order)).toBeNull();
    expect(halfSwing(half({}, 0), half(b), order)).toBeNull();
  });

  it("방이 다 같이 조용해진 것은 한 사람의 잠수가 아니다", () => {
    expect(halfSwing(half({ 민지: 900, 철수: 900 }), half({ 민지: 270, 철수: 265 }), order)).toBeNull();
  });

  it("몇 마디뿐이던 사람이 조용해진 것은 잠수로 치지 않는다", () => {
    expect(halfSwing(half({ 민지: 900, 철수: 900, 영희: 49 }), half({ 민지: 900, 철수: 900 }), order)).toBeNull();
  });
});

describe("buildRecap의 떡상·잠수", () => {
  it("데모: 7월부터 지훈이 올라오고 영희가 줄어든다. 달마다 센 수만 쓰므로 여러 해가 든 예전 통계에서도 같다", () => {
    const now = buildRecap(demoStats, { year: 2025 })!.swing!;
    expect([now.up?.name, now.down?.name]).toEqual(["지훈", "영희"]);
    expect(now.rows).toHaveLength(5);
    const old = buildRecap({ ...demoStats, fun: undefined, dailyCounts: { "2024-12-01": 3, ...demoStats.dailyCounts } }, { year: 2025 })!;
    expect(old.hours).toBeNull();
    expect(old.swing!.up?.name).toBe("지훈");
  });
});

it.each([[0, "0개"], [0.04, "0개"], [0.44, "0.4개"], [9.96, "10개"], [10.4, "10개"], [1234.5, "1,235개"]])("하루 %f → %s", (n, text) => expect(perDayText(n)).toBe(text));
