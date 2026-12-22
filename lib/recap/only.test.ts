// v4.3 AI 리포트 없이 결산만 저장하는 통계: 결산은 그대로 나오고, 대화에서 나온 말은 하나도 없다
import { describe, expect, it } from "vitest";
import { demoMessages } from "@/lib/demo/report";
import type { ChatMessage } from "@/lib/parse/parse";
import { filterYear } from "@/lib/payload/period";
import { validateRecapStats } from "@/lib/payload/validate";
import { computeStats } from "@/lib/stats/compute";
import { buildRecap } from "./build";
import { recapStats } from "./only";

const DAY = 86_400_000;
type Said = ChatMessage & { sender: string };
/** 데모(3~8월)를 92일 뒤로 밀어 결산 철에 끝나게 한 대화와, 앞 10%를 한 해 전으로 옮긴 두 해 대화. 결산할 해는 2025 */
const cut = Math.floor(demoMessages.length / 10);
const oneYear = demoMessages.map((m) => ({ ...m, ts: m.ts + 92 * DAY })) as Said[];
const twoYears = [...demoMessages.slice(0, cut).map((m) => ({ ...m, ts: m.ts - 365 * DAY })), ...demoMessages.slice(cut).map((m) => ({ ...m, ts: m.ts + 92 * DAY }))] as Said[];

const WORDY = ["habits", "unanswered", "topWords", "nicknames", "monthKeywords", "wholeSpan"];

describe("recapStats", () => {
  it.each([
    ["한 해", oneYear],
    ["두 해", twoYears],
  ])("%s 대화: 저장한 통계로 만든 결산이 원본 메시지로 만든 결산(무료 체험)과 같다", (_name, messages) => {
    const all = computeStats(messages);
    const year = buildRecap(all)!.year;
    const saved = JSON.parse(JSON.stringify(recapStats(messages, []))) as ReturnType<typeof computeStats>;
    expect(buildRecap(saved)).toEqual(buildRecap(all, { year, yearStats: computeStats(filterYear(messages, year)) }));
    expect(buildRecap(saved)!.fun.whole).toBe(false);
  });

  it("대화에서 나온 말(자주 쓰는 단어·호칭·월별 키워드)과 다른 해의 달별 수는 없다", () => {
    const all = computeStats(twoYears);
    // 전제: 전체 통계에는 있다
    expect(Object.values(all.topWords!).flat().length).toBeGreaterThan(0);
    const stats = recapStats(twoYears, [])!;
    for (const key of WORDY) expect(stats).not.toHaveProperty(key);
    expect([stats.addressTerms, stats.crossed]).toEqual([{}, []]);
    expect(Object.keys(stats.monthly).every((m) => m.startsWith("2025-"))).toBe(true);
    // 한글이 든 글자는 사람 이름과 정해 둔 말의 키뿐이다
    const names = new Set(Object.keys(stats.byPerson));
    const korean = new Set([...JSON.stringify(stats).matchAll(/"([^"]*[가-힣ㄱ-ㅎ][^"]*)"/g)].map((m) => m[1]));
    expect([...korean].filter((k) => !names.has(k))).toEqual([]);
  });

  it("결산 철이 아니거나 그해 메시지가 모자라면 null", () => {
    expect(recapStats(demoMessages, [])).toBeNull();
    expect(recapStats(oneYear.slice(-10), [])).toBeNull();
  });
});

describe("validateRecapStats", () => {
  const good = () => JSON.parse(JSON.stringify(recapStats(twoYears, []))) as Record<string, unknown> & ReturnType<typeof computeStats>;

  it("만든 그대로 받고, 순서도 바꾸지 않는다(같은 결산이면 해시가 같다)", () => {
    const stats = recapStats(twoYears, [])!;
    const r = validateRecapStats(JSON.parse(JSON.stringify(stats)));
    expect(r.ok && JSON.stringify(r.stats)).toBe(JSON.stringify(stats));
  });

  it("말이 든 칸은 받지 않는다", () => {
    const all = JSON.parse(JSON.stringify(computeStats(twoYears))) as Record<string, unknown>;
    expect(validateRecapStats(all).ok).toBe(false);
    for (const key of WORDY.slice(0, 5)) expect(validateRecapStats({ ...good(), [key]: all[key] }), key).toMatchObject({ ok: false });
    expect(validateRecapStats({ ...good(), addressTerms: { 민지: { 자기: 3 } } }).ok).toBe(false);
    expect(validateRecapStats({ ...good(), transcript: "말" }).ok).toBe(false);
  });

  it("이름 형식, 모르는 이름, 크기를 본다. 오류 문구에 이름이 없다", () => {
    const stranger = good();
    stranger.yearOnly!.byPerson["모르는이"] = 1;
    expect(validateRecapStats(stranger)).toEqual({ ok: false, error: "byPerson 밖의 stats 키" });
    expect(validateRecapStats({ ...good(), byPerson: { "<b>": 1 } })).toEqual({ ok: false, error: "이름 형식" });
    const huge = good();
    for (let i = 0; i < 60_000; i++) huge.dailyCounts[`${1000 + Math.floor(i / 10_000)}-${String(Math.floor(i / 100) % 100).padStart(2, "0")}-${String(i % 100).padStart(2, "0")}`] = i;
    expect(validateRecapStats(huge)).toEqual({ ok: false, error: "크기 초과" });
    for (const raw of [undefined, null, "x", []]) expect(validateRecapStats(raw).ok).toBe(false);
  });
});
