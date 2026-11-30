import { describe, expect, it } from "vitest";
import { bestPair, countReplyPairs, PAIR_RULES, partnerRows, REPLY_PAIR_MS } from "./pairs";

const MIN = 60_000;
const m = (sender: string, min: number) => ({ sender, ts: min * MIN });

describe("단짝 지도(v3.3)", () => {
  it("기준값을 상수로 고정한다", () => {
    expect(REPLY_PAIR_MS).toBe(10 * MIN);
    expect(PAIR_RULES).toEqual({ perPerson: 8, minStored: 2, minPair: 10, minRow: 3 });
  });

  it("A의 메시지 바로 다음이 다른 사람 B이고 10분 안일 때만 replyPairs[A][B]. 같은 사람 연속·10분 이상은 세지 않는다", () => {
    const msgs = [m("a", 0), m("b", 1), m("b", 2), m("a", 3), m("b", 4), m("a", 14) /* 10분 → 아님 */, m("c", 15), m("a", 16), m("b", 17), m("a", 18), m("b", 19)];
    // a→b 4번(0→1, 3→4, 16→17, 18→19), b→a 2번(2→3, 17→18), b→a 4→14는 10분이라 제외, a→c·c→a는 1번씩이라 저장 하한(2) 미만
    expect(countReplyPairs(msgs)).toEqual({ a: { b: 4 }, b: { a: 2 } });
  });

  it("횟수 2 미만은 버리고, 사람마다 상위 8명만", () => {
    const msgs = [m("a", 0), m("b", 1), m("a", 2), m("b", 3)];
    expect(countReplyPairs(msgs)).toEqual({ a: { b: 2 } });
    const many: ReturnType<typeof m>[] = [];
    for (let i = 0; i < 10; i++) for (let k = 0; k < 2; k++) many.push(m("a", many.length * 2), m(`p${i}`, many.length * 2 + 1));
    expect(Object.keys(countReplyPairs(many).a)).toHaveLength(8);
  });

  it("bestPair: 양방향 합이 가장 큰 짝(동률은 이름 순), 하한 10 미만이면 null", () => {
    const pairs = { a: { b: 6, c: 9 }, b: { a: 5 }, c: { a: 2 } };
    expect(bestPair(pairs)).toEqual({ a: "a", b: "b", n: 11 });
    expect(bestPair({ a: { b: 4 }, b: { a: 5 } })).toBeNull();
    expect(bestPair(undefined)).toBeNull();
    expect(bestPair({ a: { b: 5 }, b: { a: 5 }, c: { d: 10 } })).toEqual({ a: "a", b: "b", n: 10 });
  });

  it("partnerRows: 사람마다 replyPairs[나][상대] 최대 상대, 3번 미만은 뺀다", () => {
    const pairs = { a: { b: 5, c: 9 }, b: { a: 2 }, c: { a: 3, b: 3 } };
    expect(partnerRows(pairs, ["a", "b", "c", "d"])).toEqual([{ name: "a", partner: "c", n: 9 }, { name: "c", partner: "a", n: 3 }]);
  });
});
