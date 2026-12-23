import { describe, expect, it } from "vitest";
import { demoStats } from "@/lib/demo/report";
import { buildRecap } from "./build";
import { type RoomInput, roomName, roomType } from "./room";

/** [시각, 메시지 수] → 24칸 */
const hours = (...rows: [number, number][]) => {
  const out = Array<number>(24).fill(0);
  for (const [h, n] of rows) out[h] = n;
  return out;
};
const MIN = 60_000;
const base: RoomInput = { hours: hours([13, 50], [20, 40], [8, 10]), replyMs: 3 * MIN, total: 3000, weekend: 850, busiest: 40, activeDays: 200, recordedDays: 300 };
const name = (x: Partial<RoomInput>, pair = false) => roomName(roomType({ ...base, ...x }), pair);

describe("roomType", () => {
  it("때 · 모양 · 빠르기 차례로 한 낱말씩, 낱말마다 까닭이 붙는다", () => {
    const r = roomType({ ...base, hours: hours([1, 31], [14, 40], [21, 29]), busiest: 125, replyMs: 0 });
    expect(roomName(r, false)).toBe("새벽 폭주형 칼답방");
    expect(r.parts.map((p) => p.why)).toEqual(["자정~새벽 5시에 온 메시지가 31%", "가장 뜨거운 날엔 평소의 8배", "답장까지 보통 1분 미만"]);
    expect(r.quip).toBe("잠은 내일의 내가 자기로 했다");
  });

  it.each<[string, Partial<RoomInput>]>([
    ["온종일", {}],
    ["새벽", { hours: hours([0, 12], [13, 88]) }],
    ["아침", { hours: hours([8, 15], [13, 85]) }],
    ["밤", { hours: hours([20, 42], [13, 58]) }],
    ["대낮", { hours: hours([13, 60], [20, 40]) }],
    ["평일 낮", { hours: hours([13, 60], [20, 40]), weekend: 300 }],
    ["주말", { weekend: 1200 }],
    // 시간대를 모르면(예전 대화) 평일·주말만 본다
    ["주말", { hours: null, weekend: 1200 }],
    ["평일", { hours: null, weekend: 300 }],
  ])("떠드는 때: %s", (word, x) => expect(name(x)).toBe(`${word} 꾸준형 수다방`));

  it("시간대도 모르고 평일·주말도 고르면 때를 붙이지 않는다", () => {
    const r = roomType({ ...base, hours: null });
    expect(roomName(r, false)).toBe("꾸준형 수다방");
    expect(r.quip).toBe("잊을 만하면 또 말을 꺼낸다");
  });

  it.each<[string, Partial<RoomInput>]>([
    ["폭주형", { busiest: 90 }],
    ["개근형", { recordedDays: 220 }],
    ["꾸준형", { recordedDays: 400 }],
    ["생존신고형", { recordedDays: 401 }],
    // 몇 개 안 되는 방에서 하루 수십 개로는 폭주가 아니다
    ["꾸준형", { total: 400, busiest: 49, weekend: 110 }],
  ])("떠드는 모양: %s", (word, x) => expect(name(x)).toBe(`온종일 ${word} 수다방`));

  it.each<[string, string, number | null]>([
    ["칼답방", "칼답 사이", 1],
    ["수다방", "수다 사이", 5],
    ["느긋방", "느긋한 사이", 30],
    ["편지방", "펜팔 사이", 51],
  ])("답하는 빠르기: %s / %s", (group, pair, min) => {
    expect(name({ replyMs: min! * MIN })).toBe(`온종일 꾸준형 ${group}`);
    expect(name({ replyMs: min! * MIN }, true)).toBe(`온종일 꾸준형 ${pair}`);
  });

  it.each([[30_000, "왁자지껄방"], [3000, "수다방"], [2000, "소곤방"]])("답장 간격을 모르면 하루 평균으로: %i개 → %s", (total, word) => {
    expect(name({ replyMs: null, total, busiest: 40, weekend: total * 0.28, activeDays: total === 3000 ? 100 : 200, recordedDays: 300 }).split(" ").at(-1)).toBe(word);
  });

  it("답이 뜸한 방에 새 말이 와 있다고 하지 않는다", () => expect(roomType({ ...base, replyMs: 51 * MIN }).quip).toBe("늦어도 답은 꼭 온다"));
});

it("데모와, 그해만 센 값이 없는 예전 통계", () => {
  const demo = buildRecap(demoStats, { year: 2025 })!.room;
  expect(roomName(demo, false)).toBe("새벽 개근형 수다방");
  const old = buildRecap({ ...demoStats, fun: undefined, dailyCounts: { "2024-12-01": 3, ...demoStats.dailyCounts } }, { year: 2025 })!.room;
  expect(old.parts.map((p) => p.key)).toEqual(["steady", "chatty"]);
  // 이름은 어디에도 없다
  expect(JSON.stringify([demo, old])).not.toMatch(/민지|철수|영희|지훈|수아/);
});
