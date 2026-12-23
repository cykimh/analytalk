// v4.5 AI 결산 장면: 어느 대화에 결산 호출이 붙는지, 무엇을 시키는지, 저장 전에 무엇을 빼는지, 실패해도 리포트가 그대로인지
import { describe, expect, it } from "vitest";
import type { BetaMessageStreamParams } from "@anthropic-ai/sdk/resources/beta/messages";
import type { ChatMessage } from "@/lib/parse/parse";
import { buildPayload, type Payload, payloadIndex } from "@/lib/payload/build";
import { filterYear } from "@/lib/payload/period";
import { reportJson } from "@/test/generation";
import { PICKABLE_TONES } from "./concepts";
import { buildRequests, recapCallYear, type ReportCall } from "./prompt";
import { aiRecapYear, awardCount, RECAP_LIMITS } from "./recapGuide";
import type { Report, StoredRecap } from "./schema";
import { type CallResult, mergeReportCalls } from "./split";
import { validateReport } from "./validate";

const kst = (y: number, m: number, d: number, h: number, mi: number) => Date.UTC(y, m - 1, d, h, mi) - 9 * 3_600_000;
const NAMES = ["민지", "철수", "영희"];
const LINES = ["오늘 치킨 먹자", "나는 내일 갈게", "그 얘기 또 한다"];

/** 세 사람이 한 해 동안 달마다 thirty일씩. 해마다 다른 말이 하나씩 있다 */
function chat(years: number[], perMonth = 12, last = 12): ChatMessage[] {
  const rows: [string, number, string][] = [];
  for (const y of years) {
    for (let m = 1; m <= last; m++) for (let d = 1; d <= perMonth; d++) NAMES.forEach((name, k) => rows.push([name, kst(y, m, d, 20, k), LINES[k]]));
    rows.push(["민지", kst(y, 3, 14, 21, 0), `${y}년 치킨이 사라졌다 범인 나와`], ["철수", kst(y, 3, 14, 21, 1), `${y}년 범인은 나다 미안하다`]);
  }
  rows.sort((a, b) => a[1] - b[1]);
  return rows.map(([sender, ts, text], id) => ({ id, ts, sender, kind: "text", text, line: id + 1 }));
}
const payloadOf = (messages: ChatMessage[], extra: Partial<Parameters<typeof buildPayload>[0]> = {}): Payload =>
  buildPayload({ messages, tone: "fact", concept: "group", kind: "group", tokenBudget: 1_000_000, tokensPerChar: 1, ...extra });

const one = payloadOf(chat([2026]));
const two = payloadOf(chat([2025, 2026]));
const refOf = (p: Payload, text: string) => [...payloadIndex(p)].find(([, l]) => l.text.includes(text))![0];
const text = (r: BetaMessageStreamParams) => {
  const c = r.messages.at(-1)!.content;
  return typeof c === "string" ? c : "";
};
const recapReq = (p: Payload) => buildRequests(p).find((c) => c.part === "recap");

describe("결산 호출이 붙는 대화", () => {
  it("결산 철이고 그해 메시지가 넉넉할 때만 마지막에 하나", () => {
    expect(recapCallYear(one)).toBe(2026);
    expect(buildRequests(one).map((c) => c.part)).toEqual(["intro", "people", "people_2", "outro", "recap"]);
    // 여러 해가 든 대화는 마지막 해
    expect(recapCallYear(two)).toBe(2026);
    // 6월에 끝난 대화, 메시지가 적은 대화
    expect(recapCallYear(payloadOf(chat([2026], 20, 6)))).toBeNull();
    expect(recapCallYear(payloadOf(chat([2026], 2)))).toBeNull();
    expect(recapReq(payloadOf(chat([2026], 2)))).toBeUndefined();
    // 전체는 많아도 결산할 해가 적으면 없다: 2025년 가득 + 2026년 10월 며칠
    const thin = [...chat([2025]), ...chat([2026], 2)].sort((a, b) => a.ts - b.ts).map((m, id) => ({ ...m, id }));
    expect(recapCallYear(payloadOf(thin))).toBeNull();
    // 한 해만 고른 리포트
    expect(recapCallYear(payloadOf(filterYear(chat([2025, 2026]), 2025), { recapYear: 2025 } as object))).toBe(2025);
  });

  it("다른 호출과 앞부분(system·데이터·스키마)이 바이트 단위로 같아 캐시를 읽는다", () => {
    const prefix = (r: BetaMessageStreamParams) => JSON.stringify({ ...r, messages: r.messages.slice(0, -1) });
    const calls = buildRequests(two);
    for (const c of calls) expect(prefix(c.req)).toBe(prefix(calls[0].req));
    expect(new Set(calls.map((c) => text(c.req))).size).toBe(calls.length);
  });

  it("지시: 말투 인물은 리포트와 같고, 그해 줄만 쓰게 하고, 이름을 싣지 않는다", () => {
    for (const tone of PICKABLE_TONES) {
      const p = { ...two, tone };
      const [intro, recap] = [text(buildRequests(p)[0].req).split("\n"), text(recapReq(p)!.req).split("\n")];
      expect(recap.slice(0, 2), tone).toEqual(intro.slice(0, 2));
      expect(recap.at(-1)).toMatch(/^이번 응답: \[연말결산\]의 recap만 쓴다\./);
    }
    const body = text(recapReq(two)!.req);
    expect(body).toContain("날짜 헤더가 2026-로 시작하는 줄만 쓴다");
    expect(body).toContain("「2027년 예언」");
    expect(body).toContain("한 사람에 하나씩 3개");
    expect(body).toContain("장례·질병·사고·이별·이혼·해고·빚·가정사");
    for (const name of NAMES) expect(body).not.toContain(name);
  });
});

/** 결산 응답 하나를 검증한 결과 */
function check(p: Payload, recap: Partial<NonNullable<Report["recap"]>>): { recap: StoredRecap | undefined; by: Record<string, number | undefined> } {
  const raw = reportJson({
    sections: [{ part: "nag_open", icon: "🌙", title: "저녁", about: "group", paragraphs: [{ key: "p1", text: "저녁마다 모였다", evidence_ids: [] }], evidence: [] }],
    recap: { events: [], lines: [], awards: [], prophecies: [], ...recap },
  });
  const v = validateReport(raw, payloadIndex(p), p.stats, { truncated: false, tone: "fact", members: p.members });
  expect(v.status).toBe("done");
  return { recap: v.content!.recap, by: v.dropped.checks.dropped_by };
}
const event = (p: Payload, words: string, over: object = {}) => ({ title: "치킨 실종 사건", story: "치킨이 사라져 방이 뒤집혔다", msg_id: refOf(p, words), quote: words, ...over });

describe("저장 전 확인", () => {
  it("날짜와 보낸 사람은 그 메시지에서 온다. m번호가 틀려도 말이 있으면 다시 잇는다", () => {
    const words = "2026년 치킨이 사라졌다";
    const { recap } = check(two, { events: [event(two, words, { msg_id: "m0" })] });
    expect(recap).toMatchObject({ year: 2026, events: [{ title: "치킨 실종 사건", msg_id: refOf(two, words), quote: words, sender: "민지" }] });
    expect(recap!.events[0].at.slice(0, 10)).toBe("2026-03-14");
  });

  it("다른 해의 일, 없는 말, 같은 메시지를 두 번 쓴 것은 뺀다", () => {
    const now = "2026년 범인은 나다";
    const { recap, by } = check(two, {
      events: [event(two, "2025년 치킨이 사라졌다"), event(two, now), event(two, now, { title: "자백 사건" }), event(two, now, { quote: "이 방에 없는 말이다 정말" })],
    });
    expect(recap!.events.map((x) => x.title)).toEqual(["치킨 실종 사건"]);
    expect(by.recap_unmatched).toBe(3);
  });

  it("글이 길거나 자리표시자·%·개인정보가 들면 그 항목만 뺀다", () => {
    const now = "2026년 범인은 나다";
    const bad = ["가".repeat(200), "올해 {{stat:total}}개나 떠들었다", "이 방의 90%가 놀랐다", "010-1234-5678로 전화했다", " "];
    const { recap, by } = check(one, { events: bad.map((story) => event(one, now, { story })), prophecies: [{ who: "group", text: "내년에도 치킨을 먹는다" }] });
    expect(recap!.events).toEqual([]);
    expect(recap!.prophecies).toEqual([{ who: "group", text: "내년에도 치킨을 먹는다" }]);
    expect(by.recap_text).toBe(bad.length);
  });

  it("많이 와도 정한 개수까지만, 앞에서부터", () => {
    const many = [...payloadIndex(one)].slice(0, 9).map(([ref, l], i) => ({ title: `사건 ${"가나다라마바사아자"[i]}`, story: "저녁에 모였다", msg_id: ref, quote: l.text }));
    const { recap } = check(one, { events: many, lines: many.map((x) => ({ msg_id: x.msg_id, quote: x.quote, why: "이 방답다" })) });
    expect(recap!.events.map((x) => x.title.at(-1))).toEqual([..."가나다라마"]);
    expect(recap!.lines).toHaveLength(RECAP_LIMITS.lines.keep);
  });

  it("상: 한 사람에 하나, 멤버에게만, 근거 말은 그 사람이 보낸 것만 붙인다", () => {
    const award = (to: string, words: string) => ({ name: "치킨 수호상", to, reason: "끝까지 치킨을 지켰다", msg_id: refOf(one, words), quote: words });
    const { recap } = check(one, {
      awards: [award("철수", "2026년 범인은 나다"), award("영희", "2026년 치킨이 사라졌다"), award("철수", "나는 내일 갈게"), award("길동", "오늘 치킨 먹자")],
    });
    expect(recap!.awards.map((x) => [x.to, x.said?.sender])).toEqual([["철수", "철수"], ["영희", undefined]]);
  });

  it("상 개수: 말한 멤버만큼, 많아야 열둘. 잠깐 불려 온 챗봇처럼 거의 말하지 않은 이름은 세지 않고, 그만큼 넘친 상은 뒤에서부터 뺀다", () => {
    const people = (n: number, each = 500) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`멤버${i}`, each]));
    const count = (byPerson: Record<string, number>) => awardCount({ byPerson, total: Object.values(byPerson).reduce((a, b) => a + b, 0) });
    expect([1, 2, 8, 12, 20].map((n) => count(people(n)))).toEqual([2, 2, 8, 12, 12]);
    expect(count({ ...people(8, 5000), 퀴즈: 25, 낚시: 3 })).toBe(8);
    // 작은 방의 조용한 사람은 상을 받는다
    expect(count({ ...people(3, 200), 조용이: 1 })).toBe(4);

    const quiet = { ...one, stats: { ...one.stats, byPerson: { ...one.stats.byPerson, 영희: 0 } } };
    const { recap } = check(quiet, { awards: NAMES.map((to) => ({ name: "치킨 수호상", to, reason: "끝까지 치킨을 지켰다", msg_id: "m0", quote: "없음" })) });
    expect(recap!.awards.map((x) => x.to)).toEqual(["민지", "철수"]);
    expect(text(recapReq(one)!.req)).toContain("챗봇에게는 주지 않는다");
  });

  it("예언의 주인은 멤버나 방 전체. 결산 철이 아닌 대화면 통째로 없다", () => {
    const tell = (who: string) => ({ who, text: "치킨집을 차린다" });
    expect(check(one, { prophecies: [tell("민지"), tell("민지"), tell("pair"), tell("모르는 사람")] }).recap!.prophecies.map((x) => x.who)).toEqual(["민지", "group"]);
    const june = payloadOf(chat([2026], 20, 6));
    expect(aiRecapYear(june.stats)).toBeNull();
    expect(check(june, { prophecies: [tell("민지")] }).recap).toBeUndefined();
    expect(check(one, {}).recap).toBeUndefined();
  });
});

describe("합치기", () => {
  const done = (call: ReportCall, body: Record<string, unknown>): CallResult => ({
    call,
    r: { kind: "ok", raw: JSON.stringify(reportJson(body)), stopReason: "end_turn", model: "claude-sonnet-5-6", usage: null, stopCategory: null, startedStream: true },
  });
  const blank = { reading_notes: [], headline: "", dek: "" };
  const section = (part: string, about: string) => ({ part, icon: "🌙", title: "제목", about, paragraphs: [{ key: "p1", text: "저녁마다 모였다", evidence_ids: [] }], evidence: [] });
  /** 결산 호출만 바꿔 가며 합친다 */
  const merge = (recap: (call: ReportCall) => CallResult) =>
    mergeReportCalls(
      one,
      buildRequests(one).map((c) =>
        c.part === "recap"
          ? recap(c)
          : done(c, c.part === "intro" ? { sections: [section("nag_open", "group")] } : { ...blank, sections: c.part === "outro" ? [section("nag_last", "group")] : c.people.map((n) => section("nag_cards", n)) }),
      ),
    );
  const prophecies = [{ who: "group", text: "내년에도 치킨을 먹는다" }];
  const body = { ...blank, sections: [], recap: { events: [], lines: [], awards: [], prophecies } };

  it("결산 응답이 오면 리포트에 붙는다", () => {
    const m = merge((c) => done(c, body));
    expect(m.status).toBe("done");
    expect(m.content!.recap).toEqual({ year: 2026, events: [], lines: [], awards: [], prophecies });
    expect(m.content!.checks!.calls!.recap).toBe("ok");
    expect(m.content!.checks!.off_stage).toBe(0);
  });

  it("결산 응답이 실패하거나 끊겨도 리포트는 done이다", () => {
    const base = { raw: "", stopReason: null, model: "claude-sonnet-5-6", usage: null, stopCategory: null, startedStream: true } as const;
    const cases: [CallResult["r"], string][] = [
      [null, "not_started"],
      [{ ...base, kind: "error", error: "fatal" }, "fatal"],
      [{ ...base, kind: "refused" }, "refused"],
      [{ ...base, kind: "partial", raw: '{"safety":{"flag":"none"},"declined_topics":[],"recap":{"events":[{"ti' }, "timeout"],
    ];
    for (const [r, code] of cases) {
      const m = merge((call) => ({ call, r }));
      expect(m.status, code).toBe("done");
      expect(m.errorCode).toBeNull();
      expect(m.kind).toBe("ok");
      expect(m.content!.recap).toBeUndefined();
      expect(m.content!.checks!.calls!.recap).toBe(code);
    }
    expect(merge((c) => done(c, { ...blank, sections: [], recap: null })).content!.checks!.calls!.recap).toBe("empty");
  });

  it("결산 응답이 위험 신호를 알리면 리포트도 쓰지 않는다. 리포트 호출이 쓴 recap은 버린다", () => {
    expect(merge((c) => done(c, { ...body, safety: { flag: "self_harm" } })).status).toBe("safety");
    const m = mergeReportCalls(one, buildRequests(one).filter((c) => c.part !== "recap").map((c) => done(c, { sections: [section("nag_open", "group")], recap: body.recap })));
    expect(m.content!.recap).toBeUndefined();
  });
});
