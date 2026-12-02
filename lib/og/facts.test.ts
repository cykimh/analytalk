import { describe, expect, it } from "vitest";
import { ogFacts } from "./facts";

const stats = { total: 121463, dailyCounts: { "2024-01-01": 3, "2026-06-27": 9 }, busiestDay: { date: "2026-06-27", count: 9 } };

describe("ogFacts", () => {
  it("연재 제목·말투와 숫자만 쓴다", () => {
    const f = ogFacts({ concept: "group", tone: "fact", stats, report: { chemistry: { score: 92, line: "민지와 철수가 찰떡" } } });
    expect(f.title).toBe("단톡방 연재 · 잔소리하는 친구");
    expect(f.description).toBe("메시지 121,463개 · 함께한 날 909일 · 케미 온도 92°");
    expect(JSON.stringify(f)).not.toContain("민지");
  });
  it("케미 온도가 없으면 빼고, 범위 밖이면 버린다", () => {
    expect(ogFacts({ concept: "couple", tone: "warm", stats, report: null }).description).toBe("메시지 121,463개 · 함께한 날 909일");
    expect(ogFacts({ concept: "couple", tone: "warm", stats, report: { chemistry: { score: 120, line: "" } } }).chemistry).toBeNull();
  });
  it("v3.6 모르는 말투 키(새 말투를 넣고 앱만 되돌린 경우)도 깨지지 않고 'AI 리포트'로 쓴다", () => {
    const f = ogFacts({ concept: "group", tone: "someday_new" as never, stats, report: null });
    expect(f.title).toBe("단톡방 연재 · AI 리포트");
  });
  it("날이 없으면 함께한 날을 뺀다", () => {
    const f = ogFacts({ concept: "group", tone: "show", stats: { total: 5, dailyCounts: {}, busiestDay: null }, report: null });
    expect(f.description).toBe("메시지 5개");
    expect(f.days).toBeNull();
  });
});
