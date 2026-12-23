import { describe, expect, it } from "vitest";
import { demoMessages, demoStats } from "@/lib/demo/report";
import { filterYear } from "@/lib/payload/period";
import { buildPayload } from "@/lib/payload/build";
import { validatePayload } from "@/lib/payload/validate";
import type { ChatMessage } from "@/lib/parse/parse";
import { computeStats } from "@/lib/stats/compute";
import { PHRASE_KEYS } from "@/lib/stats/fun";
import { buildRecap } from "./build";
import { coupleRunners, deckArrows, deckScenes } from "./deck";
import { arrowHeadline, battingAverage, paceText, PHRASE_LABEL, rallyQuip, recapFun } from "./fun";

const demo = buildRecap(demoStats, { year: 2025 })!;
/** v4.2 전에 만든 통계(fun이 없다) */
const before = ({ fun, yearOnly, ...rest }: typeof demoStats) => (void fun, void yearOnly, rest);
/** 데모 앞 10%를 한 해 전으로 옮긴 여러 해 대화 */
const cut = Math.floor(demoMessages.length / 10);
const twoYears = [...demoMessages.slice(0, cut).map((m) => ({ ...m, ts: m.ts - 365 * 86_400_000 })), ...demoMessages.slice(cut).map((m) => ({ ...m, ts: m.ts + 92 * 86_400_000 }))] as (ChatMessage & { sender: string })[];

describe("recapFun", () => {
  it("데모: 여섯 순위가 모두 나오고, 1위 커플과 겹치는 베프 페어 칭호는 뺀다", () => {
    const f = demo.fun;
    expect(f.whole).toBe(false);
    expect(f.couples).toHaveLength(5);
    expect(f.couples.map((p) => p.n)).toEqual([...f.couples.map((p) => p.n)].sort((a, b) => b - a));
    expect(f.arrows).toHaveLength(5);
    expect(f.rally).toMatchObject({ turns: 31, date: "2025-06-17" });
    expect(f.laughs).toHaveLength(5);
    expect(f.laughs[0].rate).toBeGreaterThanOrEqual(f.laughs[4].rate);
    expect(f.phrases).toHaveLength(8);
    expect(f.loves).toBe(0);
    expect(f.awards.map((t) => t.key)).toEqual(["silence", "morning", "solo", "ask", "attend", "photo"]);
    expect(demo.titles.map((t) => t.key)).not.toContain("bff");
  });

  it("둘뿐인 방은 커플 순위·작대기가 없고 시상식은 두 사람을 견준다", () => {
    const two = computeStats(demoMessages.map((m) => ({ ...m, sender: m.sender === "민지" ? "민지" : "철수" })));
    const r = buildRecap(two, { year: 2025 })!;
    expect(r.fun.couples).toEqual([]);
    expect(r.fun.arrows).toEqual([]);
    expect(r.fun.rally).not.toBeNull();
    expect(r.fun.awards.find((t) => t.key === "attend")?.value).toMatch(/ vs /);
    expect(deckScenes(r)).not.toContain("couple");
  });

  it("v4.2 전에 만든 여러 해 대화: 남아 있는 답장 지도로 방 전체 기간을 세고 whole로 밝힌다. 티키타카·타율·영수증·칭호는 없다", () => {
    const r = buildRecap(before(computeStats(twoYears)), { year: 2025 })!;
    expect(r.fun.whole).toBe(true);
    expect(r.fun.couples[0]).not.toHaveProperty("days");
    expect(r.fun).toMatchObject({ rally: null, laughs: [], phrases: [], loves: null, nightPair: null });
    expect(r.fun.awards.map((t) => t.key)).toEqual(expect.arrayContaining(["silence", "ask", "photo"]));
    expect(r.titles).toEqual([]);
    expect(deckScenes(r)).toEqual(expect.arrayContaining(["couple", "awards"]));
  });

  it("잘린 답장 지도(받은 사람마다 상위 8명, 나머지가 적지 않다)로는 작대기·은근 케미를 말하지 않는다", () => {
    const names = Array.from({ length: 10 }, (_, i) => `사람${i}`);
    const replyPairs = Object.fromEntries(names.map((n, i) => [n, Object.fromEntries(names.filter((x) => x !== n).slice(0, 8).map((x, k) => [x, 100 - k - i]))]));
    const ten = before(computeStats(demoMessages.map((m, i) => ({ ...m, sender: names[i % 10] }))));
    const r = buildRecap({ ...ten, replyPairs }, { year: 2025 })!;
    expect(r.fun.couples).toHaveLength(5);
    expect(r.fun.arrows).toEqual([]);
    expect(r.fun.hiddenPair).toBeNull();
  });

  it("전체 기간으로 셀 때 올해 말하지 않은 사람은 커플·작대기에 나오지 않는다", () => {
    const gone = twoYears.map((m, i) => (i < cut && m.sender === "영희" ? { ...m, sender: "떠난이" } : m));
    const r = buildRecap(before(computeStats(gone)), { year: 2025 })!;
    expect(r.ranking.map((x) => x.name)).not.toContain("떠난이");
    expect(JSON.stringify(r.fun.couples) + JSON.stringify(r.fun.arrows)).not.toContain("떠난이");
  });

  it("몇 번뿐인 값은 순위로 만들지 않는다", () => {
    const tiny = computeStats(demoMessages.slice(0, 40));
    const f = buildRecap(tiny, { year: 2025 })!.fun;
    expect(f).toMatchObject({ couples: [], arrows: [], laughs: [], hiddenPair: null, nightPair: null });
  });
});

describe("yearOnly: 여러 해 대화의 새 리포트", () => {
  const p = buildPayload({ messages: twoYears, tone: "fact", concept: "group", kind: "group", tokenBudget: 10_000_000, tokensPerChar: 1 });

  it("결산할 해만 센 통계가 실리고 서버 검증을 통과한다. 뺀 값은 그해 메시지만 센 것과 같다", () => {
    expect(p.stats.yearOnly?.year).toBe(2025);
    expect(p.stats.yearOnly?.byPerson).toEqual(computeStats(filterYear(twoYears, 2025)).byPerson);
    const checked = validatePayload(JSON.parse(JSON.stringify(p)));
    // 검증을 거쳐도 글자 하나 다르지 않다(중복 확인이 쓰는 해시가 그대로다)
    expect(checked.ok && JSON.stringify(checked.payload) === JSON.stringify(p)).toBe(true);
  });

  it("공유 결산이 시간대·칭호·재미 순위를 그해 값으로 보여 준다", () => {
    const r = buildRecap(p.stats)!;
    const direct = buildRecap(computeStats(filterYear(twoYears, 2025)))!;
    expect(r.fun.whole).toBe(false);
    expect(r.fun).toEqual(direct.fun);
    expect(r.hours).toEqual(direct.hours);
    expect(r.titles).toEqual(direct.titles);
    expect(r.titles.length).toBeGreaterThan(0);
  });

  it("한 해뿐인 대화에는 싣지 않는다", () => {
    const one = buildPayload({ messages: filterYear(twoYears, 2025), tone: "fact", concept: "group", kind: "group", tokenBudget: 10_000_000, tokensPerChar: 1 });
    expect(one.stats).not.toHaveProperty("yearOnly");
  });

  it("서버 검증: members 밖의 이름, 모르는 말 키, 기간 밖의 해는 거부한다", () => {
    const bad = (edit: (s: typeof p.stats) => void) => {
      const copy = structuredClone(p);
      edit(copy.stats);
      return validatePayload(copy).ok;
    };
    expect(bad(() => {})).toBe(true);
    expect(bad((s) => (s.fun!.arrows["민지"].to = "모르는이"))).toBe(false);
    expect(bad((s) => (s.fun!.pairs[0].a = "모르는이"))).toBe(false);
    expect(bad((s) => (s.yearOnly!.fun!.phrases[0][2] = "모르는이"))).toBe(false);
    expect(bad((s) => (s.yearOnly!.byPerson["모르는이"] = 1))).toBe(false);
    expect(bad((s) => ((s.fun!.phrases[0] as unknown[])[0] = "비밀"))).toBe(false);
    expect(bad((s) => (s.yearOnly!.year = 2030))).toBe(false);
  });
});

describe("문구", () => {
  it("말 이름표가 빠짐없이 있다", () => {
    for (const key of PHRASE_KEYS) expect(PHRASE_LABEL[key]).toBeTruthy();
  });

  it("작대기 한 줄: 통한 쌍 → 몰린 사람 → 엇갈림", () => {
    const x = (from: string, to: string, mutual = false) => ({ from, to, n: 10, times: 1.5, mutual });
    expect(arrowHeadline([x("가", "나", true), x("나", "가", true), x("다", "가")])).toBe("통한 사이 1쌍");
    expect(arrowHeadline([x("나", "가"), x("다", "가"), x("가", "라")])).toBe("가에게 몰렸다");
    expect(arrowHeadline([x("가", "나"), x("나", "다"), x("다", "가")])).toBe("모두 엇갈렸다");
  });

  it("타율은 소수 셋째 자리까지", () => {
    expect([0.3448, 0.05, 1, 0].map(battingAverage)).toEqual([".345", ".050", "1.000", ".000"]);
    expect(new Set([12, 40, 69].map(rallyQuip)).size).toBe(3);
  });

  it("커플 아래 칸은 셋까지: 은근 케미·새벽 커플이 없으면 2~4위", () => {
    expect(coupleRunners(demo.fun).map((x) => x.key)).toEqual(["r0", "hidden", "night"]);
    expect(coupleRunners({ ...demo.fun, hiddenPair: null, nightPair: null }).map((x) => x.label)).toEqual(["2위", "3위", "4위"]);
    expect(coupleRunners({ ...demo.fun, couples: demo.fun.couples.slice(0, 1), hiddenPair: null, nightPair: null })).toEqual([]);
  });

  it("작대기 장면은 말 많은 여덟 명 안에서만 그린다", () => {
    const ranking = Array.from({ length: 10 }, (_, i) => ({ name: `사람${i}`, count: 10 - i, share: 0.1 }));
    const arrows = [["사람0", "사람1"], ["사람1", "사람9"], ["사람9", "사람0"]].map(([from, to]) => ({ from, to, n: 10, times: 1.5, mutual: false }));
    expect(deckArrows({ ranking, fun: { ...demo.fun, arrows } }).map((x) => x.from)).toEqual(["사람0"]);
  });
});

describe("사람 가리는 칼답(v4.4)", () => {
  const to = (name: string, sec: number) => ({ to: name, sec, n: 60 });
  const withPace = (pace: NonNullable<NonNullable<typeof demoStats.fun>["pace"]>) => ({ ...demoStats, fun: { ...demoStats.fun!, pace } });
  const order = ["민지", "철수", "영희"];

  it("차이가 큰 순. 1.3배가 안 되거나 그해에 없던 사람이 든 줄은 뺀다. 0초는 1초로 나눈다", () => {
    const pace = recapFun(
      withPace({
        민지: { fast: to("철수", 60), slow: to("영희", 77) },
        철수: { fast: to("민지", 60), slow: to("영희", 90) },
        영희: { fast: to("민지", 0), slow: to("철수", 30) },
        지훈: { fast: to("민지", 10), slow: to("철수", 100) },
      }),
      order,
      false,
    ).pace;
    expect(pace.map((x) => [x.name, x.times])).toEqual([["영희", 30], ["철수", 1.5]]);
  });

  it("둘뿐인 방과 v4.4 전에 만든 통계에는 없다", () => {
    expect(recapFun(withPace({ 민지: { fast: to("철수", 10), slow: to("철수", 90) } }), ["민지", "철수"], false).pace).toEqual([]);
    const { pace, ...old } = demoStats.fun!;
    expect(Object.keys(pace!)).toHaveLength(5);
    expect(recapFun({ ...demoStats, fun: old }, order, false).pace).toEqual([]);
    expect(deckScenes(buildRecap({ ...demoStats, fun: old }, { year: 2025 })!)).not.toContain("pace");
  });

  it.each([[0, "0초"], [45, "45초"], [60, "1분"], [94, "1분 34초"], [325, "5분 25초"]])("%i초 → %s", (sec, text) => expect(paceText(sec)).toBe(text));
});
