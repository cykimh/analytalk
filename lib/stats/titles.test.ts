import { describe, expect, it } from "vitest";
import { type ChatStats, computeStats } from "./compute";
import { spread, TITLE_RULES, titleCards } from "./titles";

const stats = (over: Partial<ChatStats>): ChatStats => ({ ...computeStats([]), ...over });
const MIN = 60_000;
const style = (texts: number, long: number) => ({ texts, chars: texts * 10, long, short: 0 });

/** 1:1(민지·철수): 칭호 여섯이 모두 나오는 통계 */
const pair = stats({
  total: 600,
  byPerson: { 민지: 320, 철수: 280 },
  initiations: { 민지: 31, 철수: 19 },
  replyMedianMs: { 민지: 1 * MIN, 철수: 12 * MIN },
  laughChars: { 민지: 5231, 철수: 840 },
  style: { 민지: style(300, 9), 철수: style(250, 30) },
  nightByPerson: { 민지: 40, 철수: 120 },
});

const row = (...a: [string, number][]) => a;

describe("titleCards (v2.9 '누가 더 ___' 칭호, v3.3 공정하게)", () => {
  it("기준값을 상수로 고정한다", () => {
    expect(TITLE_RULES).toEqual({
      minInitiations: 5,
      minReplyMessages: 10,
      minLaughChars: 10,
      minLongTexts: 20,
      minLaughRate: 0.3,
      minLongRate: 0.02,
      minNight: 5,
      minNightMessages: 20,
      shareRatio: 0.7,
      ghostMinMs: 10 * MIN,
      ghostTimes: 1.5,
      minCalled: 10,
    });
  });

  it("1:1은 두 사람을 견준다: 비율로(ㅋ는 글 메시지당, 새벽요정은 밤 비율). 한 사람에 하나 규칙은 1:1에 쓰지 않는다", () => {
    const cards = titleCards({ ...pair, replyMedianAll: 6 * MIN });
    expect(cards.map((t) => [t.key, t.title, t.value])).toEqual([
      ["obsessed", "집착왕", "민지 62% vs 철수 38%"],
      ["speedy", "광속답장러", "민지 1분 vs 철수 12분"],
      ["ghost", "읽씹 마스터", "철수 12분 vs 민지 1분"],
      ["laugh", "ㅋ 폭격기", "민지 17.4개 vs 철수 3.4개"],
      ["essay", "장문 장인", "철수 12% vs 민지 3%"],
      ["owl", "새벽요정", "철수 43% vs 민지 13%"],
    ]);
    for (const t of cards) {
      expect(t.desc.length).toBeGreaterThan(0);
      expect(t.winner).toBe(t.value.split(" ")[0]);
    }
    // v3.4 나눈 막대: 큰 값이 1위인 칭호만 [1위, 2위] 값. 광속답장러(작은 쪽이 1위)는 막대가 없다
    expect(cards.map((t) => [t.key, t.split?.map(([name]) => name) ?? null])).toEqual([
      ["obsessed", ["민지", "철수"]],
      ["speedy", null],
      ["ghost", ["철수", "민지"]],
      ["laugh", ["민지", "철수"]],
      ["essay", ["철수", "민지"]],
      ["owl", ["철수", "민지"]],
    ]);
    expect(cards[0].split).toEqual([["민지", 62], ["철수", 38]]);
    for (const t of cards) if (t.split) expect(t.split[0][1]).toBeGreaterThanOrEqual(t.split[1][1]);
  });

  it("ㅋ 폭격기·새벽요정은 개수가 아니라 비율: 말 많은 사람이 개수로 이기지 못한다", () => {
    const s = stats({
      total: 1000,
      byPerson: { 말많이: 800, 조용이: 100, 보통: 100 },
      laughChars: { 말많이: 800, 조용이: 400, 보통: 50 },
      style: { 말많이: style(700, 0), 조용이: style(90, 0), 보통: style(90, 0) },
      nightByPerson: { 말많이: 160, 조용이: 60, 보통: 5 },
    });
    const t = Object.fromEntries(titleCards(s).map((c) => [c.key, c.value]));
    expect(t.laugh).toBe("조용이 · 글 하나에 ㅋ 4.4개");
    expect(t.owl).toBe("조용이 · 메시지의 60%가 밤");
  });

  it("최소 메시지 수 미만인 사람은 비율 칭호를 못 받는다", () => {
    const s = stats({
      total: 300,
      byPerson: { a: 150, b: 140, c: 10 },
      laughChars: { a: 50, b: 20, c: 90 },
      style: { a: style(100, 0), b: style(100, 0), c: style(10, 0) },
      nightByPerson: { a: 10, b: 5, c: 9 },
    });
    const t = Object.fromEntries(titleCards(s).map((c) => [c.key, c.value]));
    expect(t.laugh).toMatch(/^a /);
    expect(t.owl).toMatch(/^a /);
  });

  it("한 사람에 칭호 하나: 1위가 이미 칭호를 가졌고 다음 사람이 1위 값의 70% 이상이면 그에게. 아니면 겹쳐 받는다", () => {
    const base = { total: 900, byPerson: { 영희: 300, 민지: 300, 철수: 300 } };
    const g = stats({
      ...base,
      initiations: { 민지: 30, 영희: 29, 철수: 5 }, // 집착왕 민지
      replyMedianMs: { 민지: 1 * MIN, 영희: 1.2 * MIN, 철수: 30 * MIN }, // 광속: 1위 민지(이미 집착왕), 영희 1.2 ≤ 1/0.7 → 영희
      replyMedianAll: 3 * MIN,
      laughChars: { 민지: 100, 영희: 300, 철수: 0 },
      style: { 영희: style(100, 0), 민지: style(100, 0), 철수: style(100, 0) }, // ㅋ 영희 3.0 vs 민지 1.0 → 영희(광속 받음, 민지는 집착왕) → 철수 0은 ㅋ 자격 없음 → 겹침
      nightByPerson: { 민지: 50, 영희: 10, 철수: 40 },
    });
    expect(titleCards(g).map((t) => [t.key, t.winner])).toEqual([
      ["obsessed", "민지"],
      ["speedy", "영희"],
      ["ghost", "철수"],
      ["laugh", "영희"],
      ["owl", "민지"],
    ]);
  });

  it("의미 없는 비율은 칭호를 주지 않는다: 모두 ㅋ·장문이 거의 없는 단톡에서 '글 하나에 ㅋ 0개'·'글의 0%'가 나오지 않는다", () => {
    // 실제 리포트(2026-11-30)에서 본 모양: 셋 다 ㅋ를 거의 안 쓰고 장문도 거의 없다. 1위가 집착왕이라 다음 사람에게 넘어가던 것
    const quiet = stats({
      total: 3000,
      byPerson: { 형: 1000, 창: 1000, 인: 1000 },
      initiations: { 형: 60, 창: 20, 인: 20 },
      laughChars: { 형: 40, 창: 30, 인: 35 },
      style: { 형: style(900, 3), 창: style(900, 2), 인: style(900, 4) },
    });
    const keys = titleCards(quiet).map((t) => t.key);
    expect(keys).not.toContain("laugh");
    expect(keys).not.toContain("essay");
    expect(titleCards(quiet).map((t) => t.value).join(" ")).not.toMatch(/ㅋ 0개|글의 0%/);
  });

  it("단톡은 하한 아래 사람에게 칭호를 넘기지 않는다: 1위만 하한을 넘으면 1위가 겹쳐 받는다", () => {
    const g = stats({
      total: 900,
      byPerson: { 민지: 300, 영희: 300, 철수: 300 },
      initiations: { 민지: 30, 영희: 5, 철수: 5 }, // 집착왕 민지
      laughChars: { 민지: 100, 영희: 25, 철수: 0 }, // ㅋ 민지 1.0, 영희 0.25(하한 0.3 아래)
      style: { 민지: style(100, 5), 영희: style(100, 1), 철수: style(100, 0) }, // 장문 민지 5%, 영희 1%(하한 2% 아래)
    });
    const t = Object.fromEntries(titleCards(g).map((c) => [c.key, c.value]));
    expect(t.laugh).toBe("민지 · 글 하나에 ㅋ 1개");
    expect(t.essay).toBe("민지 · 글의 5%");
  });

  it("1:1은 1위가 하한을 넘을 때만 두 사람을 견준다", () => {
    const low = stats({ ...pair, laughChars: { 민지: 60, 철수: 20 }, style: { 민지: style(300, 3), 철수: style(250, 2) } });
    const keys = titleCards(low).map((c) => c.key);
    expect(keys).not.toContain("laugh"); // 민지 0.2 < 0.3
    expect(keys).not.toContain("essay"); // 민지 1% < 2%
    const vs = stats({ ...pair, laughChars: { 민지: 100, 철수: 20 } }); // 민지 0.33 ≥ 0.3, 철수 0.08도 vs에 남는다
    expect(titleCards(vs).find((c) => c.key === "laugh")?.value).toBe("민지 0.3개 vs 철수 0.1개");
  });

  it("spread: 70% 선, 작을수록 좋은 칭호는 1/0.7 선, 아직 칭호 없는 다음 순위를 본다", () => {
    const top = new Set(["a"]);
    expect(spread(row(["a", 10], ["b", 7], ["c", 1]), top)).toEqual(row(["b", 7], ["a", 10], ["c", 1]));
    expect(spread(row(["a", 10], ["b", 6.9]), top)).toEqual(row(["a", 10], ["b", 6.9]));
    expect(spread(row(["a", 10], ["b", 14.2]), top, true)).toEqual(row(["b", 14.2], ["a", 10]));
    expect(spread(row(["a", 10], ["b", 14.3]), top, true)).toEqual(row(["a", 10], ["b", 14.3]));
    // 둘째도 이미 칭호가 있으면 칭호 없는 셋째를 본다
    expect(spread(row(["a", 10], ["b", 9], ["c", 8]), new Set(["a", "b"]))).toEqual(row(["c", 8], ["a", 10], ["b", 9]));
    // 1위가 칭호가 없으면 그대로
    expect(spread(row(["a", 10], ["b", 9]), new Set())).toEqual(row(["a", 10], ["b", 9]));
    // 값 0인 1위(작을수록 좋음)는 0과 같은 값만 넘긴다
    expect(spread(row(["a", 0], ["b", 1]), top, true)).toEqual(row(["a", 0], ["b", 1]));
  });

  it("읽씹 마스터는 의미 있는 느림만: 10분 이상이고 방 전체 중앙값의 1.5배 이상", () => {
    const mk = (slow: number, room: number | null | undefined) =>
      titleCards(stats({ ...pair, replyMedianMs: { 민지: 1 * MIN, 철수: slow }, replyMedianAll: room })).map((t) => t.key);
    expect(mk(12 * MIN, 6 * MIN)).toContain("ghost");
    expect(mk(9 * MIN, 1 * MIN)).not.toContain("ghost"); // 10분 미만
    expect(mk(12 * MIN, 9 * MIN)).not.toContain("ghost"); // 방 중앙값의 1.5배 미만(13.5분)
    expect(mk(12 * MIN, undefined)).not.toContain("ghost"); // 예전 통계
    expect(mk(12 * MIN, 6 * MIN)).toContain("speedy");
  });

  it("인기쟁이(단톡만, 불린 횟수 10 이상)와 베프 페어(단톡만, 서로 답장 10 이상)", () => {
    const g = stats({
      total: 900,
      byPerson: { 영희: 300, 민지: 300, 철수: 300 },
      called: { 영희: 3, 민지: 12, 철수: 40 },
      replyPairs: { 영희: { 민지: 30, 철수: 4 }, 민지: { 영희: 25, 철수: 9 }, 철수: { 민지: 2 } },
    });
    expect(titleCards(g).map((t) => [t.key, t.title, t.value])).toEqual([
      ["popular", "인기쟁이", "철수 · 불린 횟수 40번"],
      ["bff", "베프 페어", "민지 ↔ 영희 · 서로 답장 55번"],
    ]);
    // 1:1은 둘 다 뺀다
    expect(titleCards(stats({ byPerson: { 민지: 1, 철수: 1 }, called: { 민지: 99 }, replyPairs: { 민지: { 철수: 99 } } }))).toEqual([]);
    // 하한 미만
    expect(titleCards(stats({ byPerson: { a: 1, b: 1, c: 1 }, called: { a: 9 }, replyPairs: { a: { b: 4 }, b: { a: 5 } } }))).toEqual([]);
  });

  it("데이터가 모자란 칭호는 뺀다: 예전 통계(필드 없음)·문턱 미달·답장 속도가 모두 같으면 광속·읽씹 둘 다 없음", () => {
    const old = stats({ total: 600, byPerson: pair.byPerson, initiations: pair.initiations, replyMedianMs: pair.replyMedianMs });
    // 방 전체 중앙값(v2.9 통계)이 없으면 읽씹 마스터는 뺀다
    expect(titleCards(old).map((t) => t.key)).toEqual(["obsessed", "speedy"]);
    const thin = stats({
      total: 20,
      byPerson: { 민지: 9, 철수: 11 },
      initiations: { 민지: 2, 철수: 2 },
      replyMedianMs: { 민지: MIN, 철수: MIN },
      laughChars: { 민지: 9 },
      style: { 민지: style(9, 9), 철수: style(11, 0) },
      nightByPerson: { 민지: 4, 철수: 0 },
    });
    expect(titleCards(thin)).toEqual([]);
    const same = stats({ ...pair, replyMedianMs: { 민지: MIN, 철수: MIN } });
    expect(titleCards(same).map((t) => t.key)).not.toContain("speedy");
    expect(titleCards(same).map((t) => t.key)).not.toContain("ghost");
    expect(titleCards(computeStats([]))).toEqual([]);
  });
});
