import { describe, expect, it } from "vitest";
import type { ChatMessage } from "@/lib/parse/parse";
import { computeStats } from "./compute";

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const T0 = Date.UTC(2024, 5, 1) - 9 * 3_600_000;
let id = 0;
const msg = (sender: string, ts: number, text: string): ChatMessage => ({ id: id++, ts, sender, kind: "text", text, line: id });

/** 민수·찬희·으리 + (분석에서 뺀) 정우 이름을 본문에 쓰는 대화 */
function chat(): ChatMessage[] {
  const out: ChatMessage[] = [];
  const who = ["민수", "찬희", "으리"];
  for (let i = 0; i < 40; i++) {
    const t = T0 + i * 2 * DAY / 4;
    out.push(msg(who[i % 3], t, `차니 으리형 정우형 정우 정우야 대전 맛집 ${i}`));
    out.push(msg(who[(i + 1) % 3], t + MIN, `대전 가자 클밍정찬희 짜니야 차니야`));
  }
  return out;
}

describe("computeStats v3.3: 호칭·단짝·월별 키워드", () => {
  const stats = computeStats(chat(), { hiddenNames: ["정우"] });

  it("호칭 지도: 보낸 사람 → 대상(멤버만) → 호칭, 단어 목록에서는 호칭을 뺀다", () => {
    expect(stats.nicknames?.민수?.찬희?.map(([t]) => t)).toEqual(expect.arrayContaining(["차니", "클밍정찬희"]));
    expect(stats.nicknames?.민수?.으리).toEqual([["으리형", expect.any(Number)]]);
    for (const words of Object.values(stats.topWords ?? {})) {
      for (const [w] of words) expect(["차니", "짜니", "으리형", "클밍정찬희"]).not.toContain(w);
    }
  });

  it("뺀 멤버(정우)는 통계 어디에도 없다: 보낸 사람·대상·호칭·단어·키워드", () => {
    expect(JSON.stringify(stats)).not.toContain("정우");
  });

  it("단짝 지도: 서로 답한 횟수", () => {
    expect(stats.replyPairs?.민수?.찬희).toBeGreaterThan(0);
    expect(Object.keys(stats.replyPairs ?? {}).every((n) => ["민수", "찬희", "으리"].includes(n))).toBe(true);
  });

  it("월별 키워드: 달 순서이고 멤버 이름·호칭이 없다", () => {
    const months = (stats.monthKeywords ?? []).map((k) => k.month);
    expect(months).toEqual([...months].sort());
    for (const k of stats.monthKeywords ?? []) expect(["민수", "찬희", "으리", "차니", "으리형"]).not.toContain(k.word);
  });

  it("called: 멤버마다 불린 횟수(본인이 쓴 것 제외)", () => {
    expect(stats.called?.찬희).toBeGreaterThan(0);
    expect(Object.keys(stats.called ?? {}).sort()).toEqual(["민수", "으리", "찬희"]);
  });

  it("빈 대화도 깨지지 않는다", () => {
    const s = computeStats([]);
    expect(s.nicknames).toEqual({});
    expect(s.monthKeywords).toEqual([]);
    expect(s.replyPairs).toEqual({});
  });
});

describe("computeStats v3.3: 호칭 오탐 방지(리뷰 I1·I2)", () => {
  const talk = (who: string, text: string, n = 12) => Array.from({ length: n }, (_, i) => msg(who, T0 + i * MIN, text));

  it("I1: '형이 해줄게'는 준형의 별명이 아니다. 같은 꼴을 형·야와 함께 쓰면 증거가 된다", () => {
    const plain = computeStats([...talk("민수", "형이 해줄게"), ...talk("준형", "알았어")]);
    expect(plain.nicknames?.민수?.준형).toBeUndefined();
    expect(plain.called?.준형 ?? 0).toBe(0);
  });

  it("I2: 뺀 멤버(윤지)와 비슷한 '유니'는 넣은 멤버 윤진의 별명·불린 횟수에 안 들어간다", () => {
    const msgs = [...talk("민수", "유니야 어디야"), ...talk("윤진", "여기야")];
    const without = computeStats(msgs);
    expect(without.nicknames?.민수?.윤진?.[0]?.[0]).toBe("유니");
    const hidden = computeStats(msgs, { hiddenNames: ["윤지"] });
    expect(hidden.nicknames?.민수?.윤진).toBeUndefined();
    expect(hidden.called?.윤진 ?? 0).toBe(0);
    expect(JSON.stringify(hidden)).not.toContain("윤지");
  });
});
