import { describe, expect, it } from "vitest";
import { demoStats } from "@/lib/demo/report";
import { buildRecap, type Recap } from "./build";
import { busiestTimes, deckRanking, deckScenes, perDot, textUnits, titleFace, topMonthKing } from "./deck";

const demo = buildRecap(demoStats, { year: 2025 })!;
const person = (name: string, count: number, share = count / 100) => ({ name, count, share });

describe("deckScenes", () => {
  it("데모(한 해만 센 통계, 작년 없음): 작년과 비교만 빠진다", () => {
    expect(deckScenes(demo)).toEqual([
      "cover", "total", "days", "streak", "busiest", "months", "hours",
      "king", "ranking", "kings", "swing",
      "couple", "arrows", "pace", "rally", "laughs", "receipt", "titles", "awards", "room", "final",
    ]);
  });

  it("보여 줄 값이 없는 장면은 뺀다", () => {
    const thin: Recap = {
      ...demo,
      months: [...Array(11).fill(null), 40],
      monthKings: [{ month: 12, name: "민지", count: 20 }],
      streak: { days: 1, from: "2025-12-01", to: "2025-12-01" },
      hours: null,
      topHour: null,
      titles: [],
      fun: { whole: false, couples: [], hiddenPair: null, nightPair: null, arrows: [], pace: [], rally: null, laughs: [], phrases: [], loves: null, awards: [] },
      swing: null,
    };
    expect(deckScenes(thin)).toEqual(["cover", "total", "days", "busiest", "king", "ranking", "room", "final"]);
    expect(deckScenes({ ...thin, lastYear: { before: 10, now: 20, until: "12-31" } })).toContain("lastYear");
  });
});

describe("셈", () => {
  it("perDot: 점 수가 한도를 넘지 않는 가장 작은 1·2·5 단위", () => {
    expect([[30, 3000], [3000, 3000], [3001, 3000], [6831, 3000], [15001, 3000], [980_000, 3000]].map(([t, m]) => perDot(t, m))).toEqual([1, 1, 2, 5, 10, 500]);
  });

  it("busiestTimes: 대화한 날 평균의 몇 배. 1.5배 미만은 말하지 않는다", () => {
    const r = (count: number, total: number, activeDays: number) => busiestTimes({ busiest: { date: "2025-07-13", count }, total, activeDays });
    expect([r(110, 6831, 173), r(300, 1000, 10), r(1200, 1200, 12), r(12, 100, 10)]).toEqual(["2.8배", "3배", "12배", null]);
  });

  it("topMonthKing: 가장 많은 달을 가져간 사람. 같으면 올해 순위가 앞인 사람", () => {
    const ranking = [person("민지", 60), person("철수", 40)];
    const kings = (...names: string[]) => names.map((name, i) => ({ month: i + 1, name, count: 5 }));
    expect(topMonthKing({ ranking, monthKings: kings("철수", "민지", "철수") })).toEqual({ name: "철수", months: 2, all: false });
    expect(topMonthKing({ ranking, monthKings: kings("철수", "민지") })).toEqual({ name: "민지", months: 1, all: false });
    expect(topMonthKing({ ranking, monthKings: kings("철수", "철수") })).toEqual({ name: "철수", months: 2, all: true });
  });

  it("deckRanking: 다섯 명과 '그 밖 N명'. 합이 전체와 같고, 한 명만 남으면 합치지 않는다", () => {
    const ranking = Array.from({ length: 12 }, (_, i) => person(`사람${i}`, 12 - i, (12 - i) / 78));
    const rows = deckRanking({ ranking });
    expect(rows).toHaveLength(6);
    expect(rows[5]).toMatchObject({ name: "그 밖 7명", count: 28, rest: true });
    expect(rows.reduce((n, x) => n + x.share, 0)).toBeCloseTo(1);
    expect(deckRanking({ ranking: ranking.slice(0, 6) }).map((x) => x.rest)).toEqual(Array(6).fill(false));
  });

  it("titleFace: 이긴 사람과 값을 나눈다(단톡·베프 페어·1:1)", () => {
    expect(titleFace({ winner: "민지", value: "민지 · 대화 시작의 45%" })).toEqual(["민지", "대화 시작의 45%"]);
    expect(titleFace({ winner: "민지", value: "민지 ↔ 영희 · 서로 답장 831번" })).toEqual(["민지 ↔ 영희", "서로 답장 831번"]);
    expect(titleFace({ winner: "민지", value: "민지 45% vs 철수 30%" })).toEqual(["민지", "민지 45% vs 철수 30%"]);
  });

  it("textUnits: 한글은 1, 영문·숫자·빈칸은 0.62", () => {
    expect(textUnits("민지")).toBe(2);
    expect(textUnits("Kim 1")).toBeCloseTo(3.1);
  });
});
