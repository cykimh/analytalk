import { describe, expect, it } from "vitest";
import { validateReport } from "@/lib/llm/validate";
import { buildPayload, payloadIndex } from "@/lib/payload/build";
import { habitTable, partnerCardRows, unansweredRows } from "@/lib/stats/details";
import { highlightCards } from "@/lib/stats/highlights";
import { titleCards } from "@/lib/stats/titles";
import { laughType } from "@/lib/stats/laughType";
import { ALLOWED_NAMES } from "@/scripts/check-fixtures";
import { DEMO_NAMES, SCENES } from "./chat";
import { demoMessages, demoNames, demoReport, demoStats } from "./report";

describe("데모 리포트(v2.8 /demo)", () => {
  it("표시 이름은 테스트용 이름(ALLOWED_NAMES)뿐이고, 메시지 많은 순이다", () => {
    for (const name of DEMO_NAMES) expect(ALLOWED_NAMES).toContain(name);
    expect(Object.keys(demoStats.byPerson).sort()).toEqual([...DEMO_NAMES].sort());
    const counts = demoNames.map((n) => demoStats.byPerson[n]);
    expect([...counts].sort((a, b) => b - a)).toEqual(counts);
  });

  it("가짜 대화는 늘 같다(시드 고정)이고 리포트가 인용하는 장면이 그대로 들어 있다", () => {
    expect(demoMessages.length).toBeGreaterThan(3000);
    for (const scene of SCENES) {
      expect(demoMessages.some((m) => m.sender === scene.sender && m.text === scene.text && m.ts === scene.at)).toBe(true);
    }
  });

  it("AI 결산 장면(v4.5)도 검증을 그대로 통과한다: 말이 실제 메시지이고, 글자 수가 맞고, 다섯 명이 상을 하나씩 받는다", () => {
    // 가짜 대화는 8월에 끝나 결산 철이 아니다. 날짜만 석 달 밀어 11월에 끝나게 한다(해는 그대로 2025)
    const later = demoMessages.map((m) => ({ ...m, ts: m.ts + 90 * 86_400_000 }));
    const payload = buildPayload({ messages: later, tone: "fact", concept: "group", kind: "group", tokenBudget: 10_000_000, tokensPerChar: 1 });
    const recap = demoReport.recap!;
    const said = <T extends { msg_id: string; quote: string }>({ msg_id, quote }: T) => ({ msg_id, quote });
    const raw = {
      ...demoReport,
      sections: demoReport.sections.map(({ evidence, ...s }) => ({ ...s, persona: null, evidence: evidence.map(({ id, msg_id, quote }) => ({ id, msg_id, quote })) })),
      recap: {
        events: recap.events.map((e) => ({ title: e.title, story: e.story, ...said(e) })),
        lines: recap.lines.map((l) => ({ ...said(l), why: l.why })),
        awards: recap.awards.map((a) => ({ to: a.to, name: a.name, reason: a.reason, ...said(a.said!) })),
        prophecies: recap.prophecies,
      },
    };
    const kept = validateReport(raw, payloadIndex(payload), payload.stats, { truncated: false, tone: "fact", members: payload.members }).content!.recap!;
    const words = JSON.parse(JSON.stringify(kept), (key, x) => (key === "at" ? undefined : x));
    expect(words).toEqual(JSON.parse(JSON.stringify(recap), (key, x) => (key === "at" ? undefined : x)));
    expect(new Set(recap.awards.map((a) => a.to))).toEqual(new Set(DEMO_NAMES));
  });

  it("손으로 쓴 리포트가 저장 전 검증을 그대로 통과한다: 근거·따옴표 대사가 실제 메시지이고, 자리표시자가 풀리고, 지우는 것이 없다", () => {
    const payload = buildPayload({ messages: demoMessages, tone: "fact", concept: "group", kind: "group", tokenBudget: 10_000_000, tokensPerChar: 1 });
    expect(payload.msgSent).toBe(payload.msgTotal);
    const raw = {
      ...demoReport,
      recap: null,
      sections: demoReport.sections.map(({ evidence, persona, ...s }) => ({
        ...s,
        // 모델 출력 모양: 명대사는 번호·원문만
        persona: persona ? { ...persona, quotes: persona.quotes.map(({ msg_id, quote }) => ({ msg_id, quote })) } : null,
        evidence: evidence.map(({ id, msg_id, quote }) => ({ id, msg_id, quote })),
      })),
    };
    const r = validateReport(raw, payloadIndex(payload), payload.stats, { truncated: false, tone: "fact", members: payload.members });
    expect(r.status).toBe("done");
    expect(r.dropped).toMatchObject({ paragraphs: 0, evidence: 0 });
    // v3.3: 말버릇 반복은 세기만 한다(측정용). 데모는 잔소리 말투의 시그니처 문구를 문구마다 2번 이하로 쓴다
    expect(r.content?.checks).toEqual({ relinked: 0, requoted: 0, unquoted: 0, dropped_by: {}, repeats: expect.any(Array) });
    const body = demoReport.sections.flatMap((s) => s.paragraphs.map((p) => p.text)).join("\n");
    for (const phrase of ["다 보여", "또 그런다", "이번에도", "판정 나왔다", "그건 인정"]) expect(body.split(phrase).length - 1, phrase).toBeLessThanOrEqual(2);
    // v3.3 별명 칩: 사람마다 2~14자 title이 검증 뒤에도 그대로다
    expect(r.content?.sections.flatMap((s) => (s.persona?.title ? [s.persona.title] : []))).toEqual(["질문 반장", "효과음 담당", "야간 특파원", "약속 발의 담당", "무표정 해결사"]);
    expect(r.content?.chemistry).toEqual(demoReport.chemistry);
    expect(r.content?.sections.map((s) => s.evidence)).toEqual(demoReport.sections.map((s) => s.evidence));
    // v2.9: 페르소나(명대사 포함)와 관계 카드가 검증 뒤에도 그대로다
    expect(r.content?.sections.map((s) => s.persona ?? null)).toEqual(demoReport.sections.map((s) => s.persona ?? null));
    expect(r.content?.relationship).toEqual(demoReport.relationship);
    expect(r.content?.sections.flatMap((s) => s.paragraphs.map((p) => p.text))).toEqual(demoReport.sections.flatMap((s) => s.paragraphs.map((p) => p.text)));
  });

  it("v3.3: 칭호 여덟(인기쟁이·베프 페어 포함)과 숫자 부록(읽씹·버릇·호칭·단짝·월별 키워드·단어)이 모두 나오고, 자주 쓰는 단어에 숫자·링크·별명이 없다", () => {
    expect(titleCards(demoStats).map((t) => t.key)).toEqual(["obsessed", "speedy", "ghost", "laugh", "essay", "owl", "popular", "bff"]);
    expect(unansweredRows(demoStats).length).toBe(5);
    expect(habitTable(demoStats).people).toHaveLength(5);
    // 가짜 호칭: 영희·철수가 민지를 '민찌'로 부른다
    expect(demoStats.nicknames?.영희?.민지).toEqual([["민찌", expect.any(Number)]]);
    expect(partnerCardRows(demoStats)).toHaveLength(5);
    // 부록 카드는 v3.4.5에서 뺐지만 통계 값(월별 키워드·자주 쓰는 단어)은 그대로 계산한다
    expect((demoStats.monthKeywords ?? []).map((k) => k.word)).toEqual(["개강", "벚꽃", "캠핑", "장마", "휴가", "수박"]);
    const words = Object.values(demoStats.topWords ?? {});
    expect(words.map((w) => w.length)).toEqual([10, 10, 10, 10, 10]);
    for (const w of words) for (const [word] of w) expect(["민찌", "민지님", "철쑤", "철수형", "지훈쌤", "수아언니", "영희님"]).not.toContain(word);
    for (const w of words) for (const [word] of w) expect(word).toMatch(/^(?:[가-힣]+|[a-z]+)$/);
  });

  it("하이라이트 카드 6장(케미 온도부터)과 사람마다 다른 ㅋ 유형이 보인다", () => {
    const cards = highlightCards(demoStats, { chemistry: demoReport.chemistry });
    expect(cards).toHaveLength(6);
    expect(cards[0]).toMatchObject({ key: "chemistry", value: "87°" });
    const types = DEMO_NAMES.map((n) => laughType(demoStats.laughLength[n], demoStats.byPerson[n]));
    expect(new Set(types)).toEqual(new Set(["deadpan", "restrained", "classic", "burst", "maniac"]));
  });
});
