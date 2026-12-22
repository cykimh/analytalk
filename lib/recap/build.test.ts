import { describe, expect, it } from "vitest";
import { demoStats } from "@/lib/demo/report";
import type { ChatMessage } from "@/lib/parse/parse";
import { computeStats } from "@/lib/stats/compute";
import { buildRecap, dayWithWeekday, recapTitle, recapYearOf, streakQuip, yearChange } from "./build";

const kst = (day: string, h = 12, mi = 0) => Date.parse(`${day}T00:00:00Z`) + (h * 60 + mi - 9 * 60) * 60_000;
/** [날짜, 보낸 사람, 개수] 묶음 → 메시지 */
function chat(rows: [string, string, number][], hour = 12): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const [day, sender, n] of rows) {
    for (let i = 0; i < n; i++) out.push({ id: out.length, ts: kst(day, hour, i % 60), sender, kind: "text", text: `말${i}`, line: out.length + 1 });
  }
  return out;
}
const recap = (rows: [string, string, number][], opts?: Parameters<typeof buildRecap>[1]) => buildRecap(computeStats(chat(rows)), opts);

describe("recapYearOf", () => {
  it.each([
    ["2026-12-22", 2026],
    ["2026-10-01", 2026],
    ["2027-01-03", 2026],
    ["2027-02-28", 2026],
    ["2026-09-30", null],
    ["2026-03-01", null],
  ])("%s → %s", (day, year) => expect(recapYearOf(day)).toBe(year));
});

describe("buildRecap", () => {
  const rows: [string, string, number][] = [
    ["2024-06-01", "민지", 5],
    ["2025-03-02", "철수", 40],
    ["2025-12-31", "철수", 500],
    ["2026-01-01", "철수", 10],
    ["2026-01-02", "민지", 20],
    ["2026-03-10", "민지", 30],
    ["2026-03-11", "철수", 30],
    ["2026-03-12", "영희", 1],
    ["2026-11-20", "철수", 9],
  ];

  it("여러 해 통계에서 올해만 센다: 메시지·대화한 날·달·순위·이달의 수다왕·연속", () => {
    const r = recap(rows)!;
    expect(r).toMatchObject({ year: 2026, from: "2026-01-01", to: "2026-11-20", total: 100, activeDays: 6, perActiveDay: 17 });
    expect(r.busiest).toEqual({ date: "2026-03-10", count: 30 });
    // 12월은 아직 오지 않았다(null), 대화가 없던 달은 0
    expect(r.months).toEqual([30, 0, 61, 0, 0, 0, 0, 0, 0, 0, 9, null]);
    expect(r.topMonth).toEqual({ month: 3, count: 61 });
    expect(r.streak).toEqual({ days: 3, from: "2026-03-10", to: "2026-03-12" });
    expect(r.ranking.map((x) => [x.name, x.count])).toEqual([["민지", 50], ["철수", 49], ["영희", 1]]);
    expect(r.ranking.reduce((n, x) => n + x.share, 0)).toBeCloseTo(1);
    // 3월은 민지·철수가 30개로 같다 → 그해 더 많이 말한 민지
    expect(r.monthKings).toEqual([
      { month: 1, name: "민지", count: 20 },
      { month: 3, name: "민지", count: 30 },
      { month: 11, name: "철수", count: 9 },
    ]);
  });

  it("지난해와는 같은 기간(마지막 메시지 날짜까지)만 견준다. 지난해 1월 1일 앞 기록이 없으면 견주지 않는다", () => {
    expect(recap(rows)!.lastYear).toEqual({ before: 40, now: 100, until: "11-20" });
    expect(recap(rows.slice(1))!.lastYear).toBeNull();
  });

  it("1월에 내보낸 대화는 지난해 한 해 전체를 결산하고 새해 메시지는 세지 않는다", () => {
    const r = recap([...rows, ["2027-01-02", "민지", 70]])!;
    expect(r).toMatchObject({ year: 2026, total: 100, to: "2026-11-20" });
    expect(r.months[11]).toBe(0);
    expect(r.lastYear).toEqual({ before: 540, now: 100, until: "12-31" });
  });

  it("해를 나눌 수 없는 값(시각·칭호)은 여러 해 통계면 비우고, 한 해만 센 통계가 있으면 넣는다", () => {
    expect(recap(rows)).toMatchObject({ topHour: null, titles: [] });
    const yearStats = computeStats(chat(rows.filter(([d]) => d.startsWith("2026-")), 21));
    expect(recap(rows, { yearStats })!.topHour).toBe(21);
    const only = buildRecap(demoStats, { year: 2025 })!;
    expect(only.titles.length).toBeGreaterThan(3);
    expect(only.topHour).toBeGreaterThanOrEqual(0);
  });

  it("방이 올해 생겼으면 그 앞 달은 null(0개가 아니다)", () => {
    const r = recap([["2026-10-05", "민지", 20], ["2026-12-01", "철수", 20]])!;
    expect(r.months).toEqual([...Array(9).fill(null), 20, 0, 20]);
    expect(r.streak.days).toBe(1);
  });

  it("v4.1 달력: 달마다 날 수만큼, 합은 전체와 같고, 기록 앞과 오지 않은 날은 null이다. 시각별 수는 한 해만 센 통계가 있을 때만", () => {
    const r = recap(rows)!;
    expect(r.calendar.map((m) => m.length)).toEqual([31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]);
    expect(r.calendar.flat().reduce<number>((n, x) => n + (x ?? 0), 0)).toBe(r.total);
    expect([r.calendar[0][0], r.calendar[0][2], r.calendar[2][9], r.calendar[10][19], r.calendar[10][20]]).toEqual([10, 0, 30, 9, null]);
    expect(r.hours).toBeNull();
    expect(recap([["2028-02-29", "민지", 20], ["2028-12-01", "철수", 20]])!.calendar[1]).toHaveLength(29);
    const only = buildRecap(demoStats, { year: 2025 })!;
    expect(only.hours).toHaveLength(24);
    expect(only.hours!.reduce((n, x) => n + x, 0)).toBe(only.total);
    expect(only.calendar.flat().reduce<number>((n, x) => n + (x ?? 0), 0)).toBe(only.total);
  });

  it("철이 아니거나, 메시지·사람이 모자라면 없다", () => {
    expect(recap([["2026-05-05", "민지", 50], ["2026-05-06", "철수", 50]])).toBeNull();
    expect(recap([["2026-11-05", "민지", 10], ["2026-11-06", "철수", 10]])).toBeNull();
    expect(recap([["2025-11-05", "철수", 90], ["2026-11-06", "민지", 90]])).toBeNull();
    expect(buildRecap(computeStats([]))).toBeNull();
  });

  it("데모: 달 합·순위 합·날 합이 모두 전체와 같다", () => {
    const r = buildRecap(demoStats, { year: 2025 })!;
    expect(r.total).toBe(demoStats.total);
    expect(r.months.reduce<number>((n, x) => n + (x ?? 0), 0)).toBe(r.total);
    expect(r.ranking.reduce((n, x) => n + x.count, 0)).toBe(r.total);
    expect(r.streak.days).toBe(demoStats.longestStreakDays);
    expect(r.busiest).toEqual(demoStats.busiestDay);
  });
});

describe("문구", () => {
  it("제목·날짜·연속·지난해 변화", () => {
    expect([recapTitle(2026, "group"), recapTitle(2026, "couple")]).toEqual(["2026 우리 방 결산", "2026 우리 둘 결산"]);
    expect(dayWithWeekday("2026-12-22")).toBe("12월 22일 화요일");
    expect(new Set([1, 7, 30, 100].map(streakQuip)).size).toBe(4);
    expect(yearChange({ before: 100, now: 130 })).toEqual({ pct: 30, headline: "30% 늘었다", text: "작년보다 더 떠들었다" });
    expect(yearChange({ before: 100, now: 60 }).pct).toBe(-40);
    expect(yearChange({ before: 100, now: 105 }).text).toBe("작년만큼 꾸준했다");
    const headline = (before: number, now: number) => yearChange({ before, now }).headline;
    expect([headline(100, 100), headline(1000, 1004), headline(100, 101), headline(100, 60)]).toEqual(["작년과 똑같다", "작년과 거의 같다", "1% 늘었다", "40% 줄었다"]);
  });
});
