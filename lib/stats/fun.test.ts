import { describe, expect, it } from "vitest";
import { computeFun, pairFun, PHRASES, type PhraseKey } from "./fun";

const kst = (day: string, h: number, mi = 0) => Date.parse(`${day}T00:00:00Z`) + (h * 60 + mi - 9 * 60) * 60_000;
type Raw = [sender: string, day: string, h: number, mi: number, text?: string, kind?: "text" | "photo"];
const fun = (rows: Raw[]) => computeFun(rows.map(([sender, day, h, mi, text = "말", kind = "text"]) => ({ sender, ts: kst(day, h, mi), text, kind })));

/** 두 사람이 start분부터 1분마다 번갈아 n번 */
const duet = (a: string, b: string, day: string, h: number, n: number): Raw[] => Array.from({ length: n }, (_, i) => [i % 2 ? b : a, day, h, i]);

describe("computeFun", () => {
  it("베스트 커플: 10분 안에 서로 답한 횟수. 날 수와 단골 시각, 이름 순으로 적은 두 사람", () => {
    const f = fun([...duet("철수", "민지", "2026-03-01", 21, 11), ...duet("민지", "철수", "2026-03-02", 21, 6), ["민지", "2026-03-03", 9, 0], ["영희", "2026-03-03", 9, 9], ["민지", "2026-03-03", 9, 19]]);
    // 9:19는 앞말에서 딱 10분이라 답장이 아니다
    expect(f.pairs).toEqual([
      { a: "민지", b: "철수", n: 15, days: 2, hour: 21 },
      { a: "민지", b: "영희", n: 1, days: 1, hour: 9 },
    ]);
  });

  it("최장 티키타카: 셋째 사람이 끼거나 10분이 비면 끊긴다. 말한 사람이 바뀐 횟수로 센다", () => {
    const f = fun([...duet("민지", "철수", "2026-03-01", 8, 9), ["영희", "2026-03-01", 8, 9], ...duet("철수", "민지", "2026-03-04", 23, 13), ["철수", "2026-03-04", 23, 30]]);
    expect(f.rally).toEqual({ a: "철수", b: "민지", turns: 12, minutes: 12, date: "2026-03-04" });
    // 같은 사람이 이어 보낸 글은 바뀐 횟수에 넣지 않지만 끊지도 않는다
    expect(fun([["민지", "2026-03-01", 8, 0], ["민지", "2026-03-01", 8, 1], ["철수", "2026-03-01", 8, 2], ["민지", "2026-03-01", 8, 3]]).rally?.turns).toBe(2);
    expect(fun([["민지", "2026-03-01", 8, 0]]).rally).toBeNull();
  });

  it("사람 가리는 칼답: 상대마다 10분 안 답장의 평균 간격. 50번을 넘긴 상대가 둘은 있어야 하고, 10분 넘은 답은 빼고 센다", () => {
    // 민지는 철수에게 1분, 영희에게 4분 만에 답한다. 지훈에게는 49번뿐이라 견주지 않는다
    const rows: Raw[] = [];
    let min = 0;
    const say = (who: string, after: number) => rows.push([who, "2026-03-01", 0, (min += after)]);
    for (let i = 0; i < 50; i++) {
      say("철수", 30);
      say("민지", 1);
      say("영희", 30);
      say("민지", i % 2 ? 3 : 5);
      if (i > 0) {
        say("지훈", 30);
        say("민지", 9);
      }
    }
    say("철수", 30);
    say("민지", 10);
    expect(fun(rows).pace).toEqual({ 민지: { fast: { to: "철수", sec: 60, n: 50 }, slow: { to: "영희", sec: 240, n: 50 } } });
    expect(fun(duet("민지", "철수", "2026-03-01", 8, 200)).pace).toEqual({});
  });

  it("웃음 타율: 첫 답에 ㅋㅋ가 있으면 1. 웃기만 한 차례는 치지 않는다", () => {
    const f = fun([
      ["민지", "2026-03-01", 8, 0, "나 지각"],
      ["철수", "2026-03-01", 8, 1, "ㅋㅋㅋ"],
      ["민지", "2026-03-01", 8, 2, "진짜야"],
      ["영희", "2026-03-01", 8, 3, "ㅋ 조심히 와"],
    ]);
    expect(f.laughs).toEqual({ 민지: { turns: 2, hits: 1 }, 철수: { turns: 0, hits: 0 }, 영희: { turns: 0, hits: 0 } });
  });

  it("혼잣말·아침 첫 톡(새벽 5시부터가 하루)·출석·ㅠㅠ", () => {
    const f = fun([
      ["민지", "2026-03-01", 9, 0, "ㅠㅠ"],
      ["민지", "2026-03-01", 9, 1],
      ["민지", "2026-03-01", 9, 2, "사진", "photo"],
      ["민지", "2026-03-01", 9, 3, "ㅠ"],
      ["철수", "2026-03-02", 1, 0],
      ["민지", "2026-03-02", 5, 0],
    ]);
    expect(f.solo).toEqual({ 민지: 3, 철수: 1 });
    // 3월 2일 새벽 1시는 아직 3월 1일이다
    expect(f.firsts).toEqual({ 민지: 2, 철수: 0 });
    expect(f.days).toEqual({ 민지: 2, 철수: 1 });
    expect(f.cries).toEqual({ 민지: 1, 철수: 0 });
  });

  it("새벽 커플은 새벽 답장 비율이 높은 두 사람이고, 열 번 아래면 없다", () => {
    const rows = [...duet("민지", "철수", "2026-03-01", 14, 40), ...duet("민지", "철수", "2026-03-02", 1, 12), ...duet("영희", "철수", "2026-03-03", 2, 13)];
    expect(fun(rows).nightPair).toEqual({ a: "영희", b: "철수", n: 12, of: 12 });
    expect(fun(duet("민지", "철수", "2026-03-02", 1, 10)).nightPair).toBeNull();
  });

  it("말 영수증: 글마다 한 번, 가장 많이 쓴 사람. 대화 글은 남기지 않는다", () => {
    const f = fun([["민지", "2026-03-01", 9, 0, "퇴근 퇴근 하고싶다 비밀이야"], ["철수", "2026-03-01", 9, 1, "나도 퇴근"], ["철수", "2026-03-01", 9, 2, "퇴근했다"]]);
    expect(f.phrases.find(([k]) => k === "offwork")).toEqual(["offwork", 3, "철수", 2]);
    expect(f.phrases.find(([k]) => k === "love")).toEqual(["love", 0, null, 0]);
    expect(JSON.stringify(f)).not.toContain("비밀");
  });

  it.each<[PhraseKey, string[], string[]]>([
    ["drink", ["오늘 술 먹자", "맥주 콜"], ["예술이다", "미술관", "술래잡기", "기술"]],
    ["gym", ["운동 갔다 옴"], ["운동화 샀어"]],
    ["sleepy", ["졸려", "졸리다"], ["졸업식"]],
    ["meet", ["언제 한번 보자", "우리 언제 봐"], ["언제 왔어"]],
    ["love", ["사랑해"], ["사랑니"]],
    ["hungry", ["배고파", "배고프다"], ["배고니"]],
  ])("%s 말 고르기", (key, yes, no) => {
    for (const t of yes) expect(PHRASES[key].test(t), t).toBe(true);
    for (const t of no) expect(PHRASES[key].test(t), t).toBe(false);
  });
});

describe("pairFun", () => {
  // got[받은 사람][답한 사람]. 민지·철수가 말이 많고, 영희·지훈은 말이 적지만 서로에게 유독 자주 답한다
  const got = {
    민지: { 철수: 400, 영희: 40, 지훈: 40 },
    철수: { 민지: 400, 영희: 40, 지훈: 40 },
    영희: { 민지: 40, 철수: 40, 지훈: 30 },
    지훈: { 민지: 40, 철수: 40, 영희: 30 },
  };

  it("작대기는 말수를 빼고 유독 자주 답한 사람, 은근 케미는 1위 커플이 아닌 두 사람", () => {
    const r = pairFun(got);
    expect(r.pairs[0]).toEqual({ a: "민지", b: "철수", n: 800 });
    expect(Object.fromEntries(Object.entries(r.arrows).map(([from, x]) => [from, x.to]))).toEqual({ 민지: "철수", 철수: "민지", 영희: "지훈", 지훈: "영희" });
    expect(r.hiddenPair).toMatchObject({ a: "영희", b: "지훈", n: 60 });
    expect(r.hiddenPair!.times).toBeGreaterThan(1.2);
  });

  it("몇 번뿐인 답장으로는 작대기·은근 케미를 만들지 않는다. 빈 지도도 된다", () => {
    const few = pairFun({ 민지: { 철수: 9 }, 철수: { 민지: 9, 영희: 2 } });
    expect(few.arrows).toEqual({});
    expect(few.hiddenPair).toBeNull();
    expect(pairFun({})).toEqual({ pairs: [], hiddenPair: null, arrows: {} });
  });
});
