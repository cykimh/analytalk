import { describe, expect, it } from "vitest";
import { type ChatStats, computeStats } from "./compute";
import { DETAIL_RULES, HABIT_LEVELS, HABIT_STEPS, habitTable, percentCell, shareRows, KEYWORD_GROUP_FROM, keywordRows, keywordYears, nicknameCardRows, partnerCardRows, unansweredRows, wordRows } from "./details";

const stats = (over: Partial<ChatStats>): ChatStats => ({ ...computeStats([]), ...over });
const HOUR = 3_600_000;
const habits = (o: Partial<Record<string, number>>) => ({ exclaim: 0, question: 0, tilde: 0, ellipsis: 0, emoji: 0, jamo: 0, english: 0, link: 0, ...o });

describe("숫자 부록(v2.9): 읽씹 리포트·대화 버릇·자주 쓰는 단어", () => {
  it("기준값을 상수로 고정한다", () => {
    expect(DETAIL_RULES).toEqual({ maxPeople: 20, minHabitTexts: 5, minTurns: 5, nicknameTargets: 3 });
  });

  it("읽씹 리포트: 메시지 많은 순 6명까지, 차례가 5번 이상인 사람만. 비율·가장 오래 기다림·연속 최대", () => {
    const s = stats({
      byPerson: { 민지: 300, 철수: 200, 영희: 100 },
      unanswered: {
        민지: { turns: 50, ignored: 4, maxWaitMs: 2 * 24 * HOUR + 3 * HOUR, maxStreak: 2 },
        철수: { turns: 40, ignored: 10, maxWaitMs: 9 * HOUR, maxStreak: 4 },
        영희: { turns: 4, ignored: 4, maxWaitMs: null, maxStreak: 4 },
      },
    });
    expect(unansweredRows(s)).toEqual([
      // v3.4 막대 길이: 가장 높은 비율(철수 25%)을 1로
      { name: "민지", turns: 50, ignored: 4, rate: "8%", bar: 0.32, maxWait: "2일 3시간", maxStreak: 2 },
      { name: "철수", turns: 40, ignored: 10, rate: "25%", bar: 1, maxWait: "9시간", maxStreak: 4 },
    ]);
    expect(unansweredRows(computeStats([]))).toEqual([]);
    expect(unansweredRows(stats({ byPerson: { 민지: 1 } }))).toEqual([]);
  });

  it("대화 버릇: 줄 = 사람(메시지 많은 순), 칸 = 버릇. 모든 사람 값이 같은 칸(모두 0 포함)은 뺀다. 칸마다 1위", () => {
    const s = stats({
      byPerson: { 민지: 300, 철수: 200, 영희: 100, 지훈: 90, 수아: 80 },
      habits: {
        민지: habits({ exclaim: 30, question: 10, tilde: 10 }),
        철수: habits({ exclaim: 5, question: 20, jamo: 8, tilde: 4 }),
        영희: habits({ tilde: 2 }),
        지훈: habits({}),
        수아: habits({ link: 50 }),
      },
      style: {
        민지: { texts: 100, chars: 1, long: 0, short: 0 },
        철수: { texts: 40, chars: 1, long: 0, short: 0 },
        영희: { texts: 4, chars: 1, long: 0, short: 0 },
        지훈: { texts: 20, chars: 1, long: 0, short: 0 },
        수아: { texts: 60, chars: 1, long: 0, short: 0 },
      },
      media: { 민지: { photo: 0, emoticon: 60, link: 0 }, 철수: { photo: 0, emoticon: 20, link: 0 }, 영희: { photo: 0, emoticon: 5, link: 0 }, 지훈: { photo: 0, emoticon: 9, link: 0 }, 수아: { photo: 0, emoticon: 8, link: 0 } },
    });
    const t = habitTable(s);
    // 영희는 글 메시지가 5개 미만이라 빠진다. 말줄임·영어·이모지(유니코드)는 모두 0이라 칸이 없다
    expect(t.people).toEqual(["민지", "철수", "지훈", "수아"]);
    expect(t.columns.map((c) => [c.symbol, c.name])).toEqual([["!", "느낌표"], ["?", "물음표"], ["~", "물결"], ["ㅇㅇ", "자음 축약"], ["🔗", "링크"], ["😀", "이모티콘"]]);
    expect(t.rows).toEqual([
      { name: "민지", values: ["30", "10", "10", "0", "0", "20"], levels: [3, 1, 3, 0, 0, 3] },
      { name: "철수", values: ["13", "50", "10", "20", "0", "10"], levels: [1, 3, 3, 3, 0, 2] },
      { name: "지훈", values: ["0", "0", "0", "0", "0", "10"], levels: [0, 0, 0, 0, 0, 2] },
      { name: "수아", values: ["0", "0", "0", "0", "83", "10"], levels: [0, 0, 0, 0, 3, 2] },
    ]);
    // v3.4 칸 진하기: 그 칸 1위 값에 견준 비율 0.9 이상 3단계, 0.5 이상 2단계, 그 아래 1단계(0은 칠하지 않는다). 1위는 늘 가장 진하다
    expect(HABIT_LEVELS).toBe(3);
    expect(HABIT_STEPS).toEqual({ mid: 0.5, top: 0.9 });
    t.tops.forEach((r, c) => expect(t.rows[r].levels[c]).toBe(HABIT_LEVELS));
    // 이모티콘은 전체 메시지 중 비율(민지 60/300 = 20%). 동률 1위는 앞사람
    expect(t.tops).toEqual([0, 1, 0, 1, 3, 0]);
    expect(habitTable(computeStats([]))).toEqual({ people: [], columns: [], rows: [], tops: [] });
  });

  it("대화 버릇: 100%는 세 자리가 칸을 넘지 않게 '99+'로 보인다(리뷰 M4)", () => {
    expect([0, 0.004, 0.5, 0.994, 0.995, 1].map(percentCell)).toEqual(["0", "0", "50", "99", "99+", "99+"]);
    const s = stats({
      byPerson: { 가영: 100, 나영: 90 },
      habits: { 가영: habits({ exclaim: 100 }), 나영: habits({ exclaim: 30 }) },
      style: { 가영: { texts: 100, chars: 1, long: 0, short: 0 }, 나영: { texts: 90, chars: 1, long: 0, short: 0 } },
    });
    expect(habitTable(s).rows.map((r) => r.values)).toEqual([["99+"], ["33"]]);
  });

  it("대화 버릇: 20명까지 모두(메시지 많은 순), 21번째부터는 자른다", () => {
    const names = Array.from({ length: 22 }, (_, i) => `멤버${String(i + 1).padStart(2, "0")}`);
    const s = stats({
      byPerson: Object.fromEntries(names.map((n, i) => [n, 1000 - i])),
      habits: Object.fromEntries(names.map((n, i) => [n, habits({ exclaim: i })])),
      style: Object.fromEntries(names.map((n) => [n, { texts: 100, chars: 1, long: 0, short: 0 }])),
    });
    const t = habitTable(s);
    expect(t.people).toHaveLength(20);
    expect(t.people[0]).toBe("멤버01");
    expect(t.rows[19].values).toEqual(["19"]);
    expect(wordRows(stats({ byPerson: s.byPerson, topWords: Object.fromEntries(names.map((n) => [n, [["치킨", 2]] as [string, number][]])) }))).toHaveLength(20);
  });

  it("호칭 지도·단짝 지도·월별 키워드 카드의 줄", () => {
    const s = stats({
      byPerson: { 민수: 300, 찬희: 200, 으리: 100 },
      nicknames: { 찬희: { 민수: [["밈수", 9]] }, 민수: { 찬희: [["차니", 500], ["짜니", 16]], 으리: [["으리형", 388]] } },
      replyPairs: { 민수: { 찬희: 50, 으리: 3 }, 찬희: { 민수: 40 }, 으리: { 민수: 2 } },
      monthKeywords: [{ month: "2024-06", word: "대전", count: 14 }, { month: "2025-01", word: "눈", count: 9 }],
    });
    expect(nicknameCardRows(s)).toEqual([
      { name: "민수", targets: [{ target: "찬희", terms: [["차니", 500], ["짜니", 16]], total: 516 }, { target: "으리", terms: [["으리형", 388]], total: 388 }] },
      { name: "찬희", targets: [{ target: "민수", terms: [["밈수", 9]], total: 9 }] },
    ]);
    expect(partnerCardRows(s)).toEqual([{ name: "민수", partner: "찬희", n: 50, bar: 1 }, { name: "찬희", partner: "민수", n: 40, bar: 0.8 }]);
    expect(keywordRows(s)).toEqual([{ label: "24년 6월", word: "대전", count: 14 }, { label: "25년 1월", word: "눈", count: 9 }]);
    for (const f of [nicknameCardRows, partnerCardRows, keywordRows, keywordYears]) expect(f(computeStats([]))).toEqual([]);
    // v3.3: 12달을 넘으면 화면이 연도별 한 줄로 묶는다
    expect(KEYWORD_GROUP_FROM).toBe(12);
    expect(keywordYears(s)).toEqual([
      { year: "2024", months: [{ month: 6, word: "대전", count: 14 }] },
      { year: "2025", months: [{ month: 1, word: "눈", count: 9 }] },
    ]);
  });

  it("자주 쓰는 단어: 메시지 많은 순 6명까지, 단어가 있는 사람만", () => {
    const s = stats({
      byPerson: { 민지: 300, 철수: 200, 영희: 100 },
      topWords: { 민지: [["치킨", 30], ["피자", 2]], 철수: [], 영희: [["netflix", 4]] },
    });
    expect(wordRows(s)).toEqual([
      { name: "민지", words: [["치킨", 30], ["피자", 2]] },
      { name: "영희", words: [["netflix", 4]] },
    ]);
    expect(wordRows(computeStats([]))).toEqual([]);
  });

  it("v3.4 대화 지분: 메시지 많은 순 20명까지, 지분 %·개수, 막대는 1위를 1로. 말한 사람이 둘 미만이면 없다", () => {
    const s = stats({ total: 400, byPerson: { 철수: 100, 민지: 300 } });
    expect(shareRows(s)).toEqual([
      { name: "민지", share: "75%", count: 300, bar: 1 },
      { name: "철수", share: "25%", count: 100, bar: 1 / 3 },
    ]);
    expect(shareRows(stats({ total: 5, byPerson: { 민지: 5 } }))).toEqual([]);
    expect(shareRows(computeStats([]))).toEqual([]);
    const many = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`사람${String(i).padStart(2, "0")}`, 100 - i]));
    expect(shareRows(stats({ total: 2200, byPerson: many }))).toHaveLength(DETAIL_RULES.maxPeople);
  });
});
