import { describe, expect, it } from "vitest";
import { findNicknames, NICKNAME_RULES, nicknamesByTarget, nicknameRows } from "./nicknames";

const M = (o: Record<string, number>) => new Map(Object.entries(o));
/** voc: 그 보낸 사람이 야·아를 붙여 부른 꼴. 기본은 words의 모든 꼴(= 모두 "차니야"처럼 불러 본 것). [] 면 증거 없음 */
const find = (
  sender: string,
  words: Record<string, number>,
  members: string[],
  mentions: Record<string, number> = {},
  extra: { voc?: string[]; excluded?: string[] } = {},
) =>
  findNicknames({ [sender]: M(words) }, { [sender]: M(mentions) }, members, {
    vocatives: { [sender]: new Set(extra.voc ?? Object.keys(words)) },
    excluded: extra.excluded,
  });
const MEMBERS = ["민수", "찬희", "으리", "창엽"];

describe("호칭 지도(v3.3)", () => {
  it("기준값을 상수로 고정한다", () => {
    expect(NICKNAME_RULES).toEqual({ minCount: 5, minMentions: 3, maxCost: 0.6, ambiguousGap: 0.25, minPrefix: 3, maxTargets: 6, maxTerms: 3 });
  });

  it("실제 모양의 별명을 대상 멤버에 짝짓는다", () => {
    const r = find("민수", { 차니: 400, 짜니: 116, 으리형: 388, 엽이형: 50, 클밍정찬희: 30, 밈수: 9 }, ["민수", "찬희", "으리", "창엽"]);
    expect(r.nicknames.민수.찬희).toEqual([["차니", 400], ["짜니", 116], ["클밍정찬희", 30]]);
    expect(r.nicknames.민수.으리).toEqual([["으리형", 388]]);
    expect(r.nicknames.민수.창엽).toEqual([["엽이형", 50]]);
    // 보낸 사람(민수) 자신을 부르는 말은 건너뛴다
    expect(r.nicknames.민수.민수).toBeUndefined();
    expect([...r.nickWords].sort()).toEqual(["엽이형", "으리형", "차니", "짜니", "클밍정찬희"].sort());
  });

  it("다른 사람이 쓴 밈수는 민수의 별명", () => {
    const r = find("찬희", { 밈수: 9 }, MEMBERS);
    expect(r.nicknames.찬희.민수).toEqual([["밈수", 9]]);
  });

  it("이름 그대로는 호칭이 아니라 불린 횟수로만 센다(민수야는 조사를 떼 민수)", () => {
    const r = find("찬희", { 민수: 40, 으리: 3, 으리형: 6 }, MEMBERS);
    expect(r.called).toEqual({ 민수: 40, 으리: 9 });
    expect(r.nicknames.찬희.으리).toEqual([["으리형", 6]]);
    expect(r.nicknames.찬희.민수).toBeUndefined();
  });

  it("오탐: 이름과 우연히 비슷한 흔한 말은 호칭이 아니다", () => {
    const common = { 민속: 20, 민주: 20, 하루: 20, 수업: 20, 지금: 20, 하나: 20, 미니: 20, 소리: 20, 웃음소리: 20, 민수기: 20, 고민수: 20, 아이: 20, 친구: 20 };
    for (const members of [["민수", "철수"], ["하늘", "지수"], ["수아", "소리"], ["민수", "한솔"]]) {
      const r = find("영희", common, members);
      // 소리 멤버가 있으면 소리 그대로는 이름이라 센다. 호칭(nickWords)에는 어떤 흔한 말도 없어야 한다
      expect([...r.nickWords], members.join()).toEqual([]);
    }
  });

  it("오탐: 횟수가 모자라면 후보가 아니다(minCount 5, @멘션은 3)", () => {
    expect(find("영희", { 차니: 4 }, MEMBERS).nickWords.size).toBe(0);
    expect(find("영희", { 차니: 2 }, MEMBERS, { 차니: 3 }).nicknames.영희.찬희).toEqual([["차니", 2]]);
  });

  it("애매하면(두 멤버에 비슷) 버린다", () => {
    // 민수·민우 둘 다와 비슷한 '민이'
    const r = find("영희", { 미누: 20 }, ["민수", "민우"]);
    expect(r.nickWords.size).toBe(0);
  });

  it("두 글자 성 뺀 이름 + 호칭(엽이·으리형)은 같은 이름이면 호칭, 다른 멤버의 이름과 같으면 그 멤버", () => {
    const r = find("영희", { 으리형: 10, 창엽님: 7 }, MEMBERS);
    expect(r.nicknames.영희.으리).toEqual([["으리형", 10]]);
    expect(r.nicknames.영희.창엽).toEqual([["창엽님", 7]]);
  });

  it("멤버가 아닌(뺀) 사람의 이름은 대상이 될 수 없다: 대상은 members뿐", () => {
    const r = find("민수", { 영수형: 30, 영수: 30 }, ["민수", "찬희"]);
    expect(r.nicknames).toEqual({});
    expect(r.called).toEqual({});
  });

  it("보내는 쪽 정리: 호칭 상위 3개·대상 상위 6명, 큰 순서", () => {
    const words = { 차니: 5, 짜니: 9, 찬희형: 7, 찬희님: 6 };
    const r = find("민수", words, MEMBERS);
    expect(r.nicknames.민수.찬희).toEqual([["짜니", 9], ["찬희형", 7], ["찬희님", 6]]);
  });

  it("nicknamesByTarget: 모든 보낸 사람의 횟수를 합쳐 대상마다 상위 호칭", () => {
    const stats = { nicknames: { 민수: { 찬희: [["차니", 10], ["짜니", 2]] as [string, number][] }, 으리: { 찬희: [["짜니", 9]] as [string, number][] } } };
    expect(nicknamesByTarget(stats, 2)).toEqual({ 찬희: ["짜니", "차니"] });
    expect(nicknamesByTarget({})).toEqual({});
  });

  it("nicknameRows: 사람 순서대로, 호칭 없는 사람은 뺀다", () => {
    const n = { 철수: { 민지: [["민찌", 5]] as [string, number][] } };
    expect(nicknameRows(n, ["민지", "철수"], 3)).toEqual([{ name: "철수", targets: [{ target: "민지", terms: [["민찌", 5]], total: 5 }] }]);
    expect(nicknameRows(undefined, ["민지"], 3)).toEqual([]);
  });

  // ── v3.3 리뷰 I1·I2 ──

  const REVIEW_TABLE: [string, string, string][] = [
    ["준형", "형이", "형이 해줄게"],
    ["준일", "일이", "일이 너무 많아"],
    ["은정", "정이", "정이 많이 들었다"],
    ["수진", "진이", "진이 다 빠졌어"],
    ["수진", "수지", "수지 신곡"],
    ["지운", "운이", "운이 좋았네"],
    ["한결", "결이", "결이 다르다"],
    ["현진", "현지", "현지에서 먹은"],
    ["유진", "유지", "현상 유지 중"],
    ["민수", "미수", "미수 처리됐어"],
    ["솔비", "소리", "소리 좀 줄여"],
    ["서연", "서영", "서영이랑"],
    ["윤아", "유나", "유나 결혼한대"],
  ];

  it.each(REVIEW_TABLE)("오탐(I1, 증거 없음): %s에게 '%s'(%s)를 10번 써도 별명이 아니다", (member, word) => {
    const r = find("영희", { [word]: 10 }, [member, "철수"], {}, { voc: [] });
    expect(r.nicknames).toEqual({});
    expect(r.called).toEqual({});
    expect(r.nickWords.size).toBe(0);
  });

  it.each(REVIEW_TABLE)("오탐(I1, 야를 붙여 써도): %s에게 '%s'는 흔한 말·다른 이름·한 글자 명사라 별명이 아니다", (member, word) => {
    const r = find("영희", { [word]: 10 }, [member, "철수"], {}, { voc: [word] });
    expect(r.nicknames).toEqual({});
    expect(r.called).toEqual({});
  });

  it("증거가 있으면 받는다: 엽이야·엽이형·@엽이(N3), 차니야(N2), 밈수야(N1)", () => {
    expect(find("영희", { 엽이: 6 }, MEMBERS, {}, { voc: ["엽이"] }).nicknames.영희.창엽).toEqual([["엽이", 6]]);
    expect(find("영희", { 엽이: 6 }, MEMBERS, {}, { voc: [] }).nicknames).toEqual({});
    // 같은 꼴을 호칭(형)과 같이 쓴 적이 있으면 증거다
    expect(find("영희", { 엽이: 6, 엽이형: 5 }, MEMBERS, {}, { voc: [] }).nicknames.영희.창엽).toEqual([["엽이", 6], ["엽이형", 5]]);
    // @멘션도 증거다
    expect(find("영희", { 엽이: 6 }, MEMBERS, { 엽이: 1 }, { voc: [] }).nicknames.영희.창엽).toEqual([["엽이", 6]]);
    expect(find("영희", { 차니: 6 }, MEMBERS, {}, { voc: [] }).nicknames).toEqual({});
    expect(find("영희", { 밈수: 6 }, MEMBERS, {}, { voc: [] }).nicknames).toEqual({});
    expect(find("영희", { 밈수: 6 }, MEMBERS, {}, { voc: ["밈수"] }).nicknames.영희.민수).toEqual([["밈수", 6]]);
  });

  it("증거는 같은 보낸 사람 것만: 다른 사람이 야를 붙인 꼴은 쓰지 않는다", () => {
    const r = findNicknames({ 영희: M({ 엽이: 6 }), 철수: M({ 대전: 1 }) }, {}, MEMBERS, { vocatives: { 철수: new Set(["엽이"]) } });
    expect(r.nicknames).toEqual({});
  });

  it("N4(이름이 통째로 든 긴 말)는 증거가 필요 없다", () => {
    expect(find("영희", { 클밍정찬희: 6 }, MEMBERS, {}, { voc: [] }).nicknames.영희.찬희).toEqual([["클밍정찬희", 6]]);
  });

  it("I2: 뺀 멤버와 비슷하면 그 말은 map·called·nickWords 어디에도 없다", () => {
    const members = ["민수", "윤진"];
    // 증거는 있어도 윤지(뺀 멤버)와 윤진에 똑같이 비슷해 버린다
    const r = find("민수", { 유니: 10 }, members, {}, { excluded: ["윤지"] });
    expect(r.nicknames).toEqual({});
    expect(r.called).toEqual({});
    expect(r.nickWords.size).toBe(0);
    expect(r.callWords.size).toBe(0);
    // 뺀 멤버가 없으면 같은 말이 윤진의 별명이다(대조)
    expect(find("민수", { 유니: 10 }, members).nicknames.민수.윤진).toEqual([["유니", 10]]);
  });

  it("I2: 차니는 뺀 멤버 찬희와 넣은 멤버 찬우에 똑같이 비슷해 버린다", () => {
    const r = find("민수", { 차니: 10 }, ["민수", "찬우"], {}, { excluded: ["찬희"] });
    expect(r.nicknames).toEqual({});
    expect(r.called).toEqual({});
  });

  it("I2: 뺀 멤버의 이름꼴이 넣은 멤버와 같으면 미끼로 쓰지 않는다", () => {
    const r = find("영희", { 차니: 10 }, MEMBERS, {}, { excluded: ["찬희"] });
    expect(r.nicknames.영희.찬희).toEqual([["차니", 10]]);
  });
});
