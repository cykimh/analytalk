import { describe, expect, it } from "vitest";
import { demoReport, demoStats } from "@/lib/demo/report";
import type { StoredQuote, StoredReport } from "@/lib/llm/schema";
import { type ChatStats, computeStats } from "@/lib/stats/compute";
import { habitTable, partnerCardRows, shareRows } from "@/lib/stats/details";
import { titleCards } from "@/lib/stats/titles";
import { buildQuiz, type QuizQuestion, type QuoteQuestion, QUIZ_RULES, quizVerdict, type StatQuestion, statSources } from "./build";

type Section = StoredReport["sections"][number];

let seq = 0;
const q = (sender: string, quote: string, msg_id = `m${++seq}`): StoredQuote => ({ msg_id, quote, sender, at: "2025-03-01T21:05:00+09:00" });

/** 사람 섹션 하나: 명대사(persona.quotes)와 근거(evidence) */
function section(about: string, quotes: StoredQuote[], evidence: StoredQuote[] = []): Section {
  return {
    part: "nag_cards",
    icon: "🙄",
    title: about,
    about,
    paragraphs: [],
    evidence: evidence.map((e, i) => ({ id: `e${i}`, ...e })),
    persona: {
      one_line: "",
      traits: { communication: "", emotion: "", humor: "", energy: "" },
      interests: [],
      hashtags: [],
      hidden_side: "",
      tips: "",
      quotes,
    },
  } as unknown as Section;
}

const reportOf = (sections: Section[]) => ({ sections });

/** 메시지 수만 있는 통계(칭호·버릇·단짝·지분 카드가 없다 → 인용 문제만 나온다) */
const statsOf = (byPerson: Record<string, number>): ChatStats => ({ ...computeStats([]), byPerson });
const quotesOf = (quiz: QuizQuestion[]) => quiz.filter((x): x is QuoteQuestion => x.kind === "quote");
const statsIn = (quiz: QuizQuestion[]) => quiz.filter((x): x is StatQuestion => x.kind === "stat");

describe("buildQuiz", () => {
  it("데모 리포트로 10문제(인용 6 + 기록 4)를 만들고, 인용 문제의 정답은 그 인용을 보낸 사람이며 보기에 들어 있다", () => {
    const quiz = buildQuiz(demoReport, demoStats);
    expect(quiz).toHaveLength(QUIZ_RULES.maxQuestions);
    expect(statsIn(quiz)).toHaveLength(QUIZ_RULES.maxStatQuestions);
    expect(quotesOf(quiz)).toHaveLength(QUIZ_RULES.maxQuestions - QUIZ_RULES.maxStatQuestions);
    // 명대사와 근거가 같은 메시지면 명대사 쪽 글이 먼저다
    const sources = demoReport.sections.flatMap((s) => [...(s.persona?.quotes ?? []), ...s.evidence]);
    for (const item of quotesOf(quiz)) {
      const src = sources.find((x) => x.msg_id === item.id && x.quote === item.quote);
      expect(src, item.id).toBeDefined();
      expect(item.answer).toBe(src!.sender);
      expect(item.at).toBe(src!.at);
      expect(item.options).toContain(item.answer);
      expect(new Set(item.options).size).toBe(item.options.length);
      expect(item.options).toHaveLength(QUIZ_RULES.maxOptions);
    }
    // 같은 메시지는 한 번만
    expect(new Set(quiz.map((x) => x.id)).size).toBe(quiz.length);
  });

  it("같은 리포트면 누가 열어도 같은 문제·같은 보기 순서다(점수를 견줄 수 있게)", () => {
    expect(buildQuiz(demoReport, demoStats)).toEqual(buildQuiz(demoReport, demoStats));
  });

  it("인용은 사람마다 돌아가며 고르게 낸다: 남는 자리는 메시지 많은 사람부터", () => {
    const counts: Record<string, number> = {};
    for (const item of quotesOf(buildQuiz(demoReport, demoStats))) counts[item.answer] = (counts[item.answer] ?? 0) + 1;
    // 인용 자리 6개: 다섯 명이 하나씩, 가장 많이 말한 민지가 남는 한 자리를 받는다
    expect(counts).toEqual({ 민지: 2, 영희: 1, 철수: 1, 지훈: 1, 수아: 1 });
  });

  it("메시지 수만 있는 통계(예전 대화)면 인용 문제만 10개다: 쓸 말이 하나뿐인 사람은 하나", () => {
    const quiz = buildQuiz(demoReport, statsOf(demoStats.byPerson));
    expect(quiz).toHaveLength(QUIZ_RULES.maxQuestions);
    expect(statsIn(quiz)).toEqual([]);
    const counts: Record<string, number> = {};
    for (const item of quiz) counts[item.answer] = (counts[item.answer] ?? 0) + 1;
    // 데모의 수아는 '아무거나'·'내가 할게'(다섯 글자 미만)를 빼면 쓸 말이 하나다
    expect(counts).toEqual({ 민지: 3, 영희: 2, 철수: 2, 지훈: 2, 수아: 1 });
  });

  it("자리가 모자라면 명대사를 근거보다 먼저 쓴다", () => {
    const names = ["가람", "나래", "다솜", "라온", "마루"];
    const quiz = buildQuiz(
      reportOf(
        names.map((n, i) =>
          section(n, [q(n, `첫째 명대사 ${i}번`), q(n, `둘째 명대사 ${i}번`)], [q(n, `근거로만 나온 말 ${i}번`), q(n, `근거 또 하나 ${i}번`)]),
        ),
      ),
      statsOf(Object.fromEntries(names.map((n, i) => [n, 50 - i]))),
    );
    expect(quiz).toHaveLength(QUIZ_RULES.maxQuestions);
    expect(statsIn(quiz)).toEqual([]);
    for (const item of quotesOf(quiz)) expect(item.quote).not.toMatch(/근거/);
  });

  it("문제 순서가 사람 순서대로 돌지 않는다(정답이 순서로 드러나지 않게)", () => {
    const answers = buildQuiz(demoReport, demoStats).map((x) => x.answer);
    const people = Object.keys(demoStats.byPerson).sort((a, b) => demoStats.byPerson[b] - demoStats.byPerson[a]);
    expect(answers).not.toEqual([...people, ...people]);
    // 같은 사람이 연달아 정답이 되지 않는다(문제 수가 사람보다 많을 때도 섞어 둔다)
    for (let i = 1; i < answers.length; i++) expect(answers[i], `문제 ${i + 1}`).not.toBe(answers[i - 1]);
  });

  it("너무 짧은 말(ㅋ·ㅎ·문장부호를 빼고 다섯 글자 미만)과 너무 긴 말은 문제로 내지 않는다", () => {
    const quiz = buildQuiz(
      reportOf([
        section("가람", [q("가람", "ㅋㅋㅋㅋㅋㅋ"), q("가람", "ㅇㅋ 알았어"), q("가람", "배고프다!!"), q("가람", "가".repeat(QUIZ_RULES.maxChars + 1))]),
        section("나래", [q("나래", "오늘 저녁 뭐 먹을까"), q("나래", "주말에 다 같이 보자")]),
        section("다솜", [q("다솜", "새벽 두 시에 라면 끓이는 중")]),
      ]),
      statsOf({ 가람: 30, 나래: 20, 다솜: 10 }),
    );
    expect(quotesOf(quiz).map((x) => x.quote).sort()).toEqual(["새벽 두 시에 라면 끓이는 중", "오늘 저녁 뭐 먹을까", "주말에 다 같이 보자"].sort());
  });

  it("정답인 사람의 이름이 든 말, 두 사람이 똑같이 한 말, 통계에 없는 사람의 말은 뺀다", () => {
    const quiz = buildQuiz(
      reportOf([
        section("가람", [q("가람", "가람이가 쏜다 오늘은"), q("가람", "다들 내일 몇 시에 와"), q("가람", "주말에 뭐 해 다들")]),
        section("나래", [q("나래", "주말에 뭐 해 다들"), q("나래", "오늘 저녁 뭐 먹을까"), q("나래", "사진 잘 나왔다 진짜")]),
        section("숨은사람", [q("숨은사람", "나 이번 주에 못 가")]),
      ]),
      statsOf({ 가람: 30, 나래: 20 }),
    );
    expect(quotesOf(quiz).map((x) => x.quote).sort()).toEqual(["다들 내일 몇 시에 와", "사진 잘 나왔다 진짜", "오늘 저녁 뭐 먹을까"].sort());
    for (const item of quiz) expect(item.options).not.toContain("숨은사람");
  });

  it("명대사와 근거가 같은 메시지를 가리키면 한 문제만 낸다", () => {
    const same = q("가람", "다들 내일 몇 시에 와", "m900");
    const quiz = buildQuiz(
      reportOf([
        section("가람", [same, q("가람", "오늘은 내가 예약할게")], [{ ...same }]),
        section("나래", [q("나래", "오늘 저녁 뭐 먹을까")]),
      ]),
      statsOf({ 가람: 30, 나래: 20 }),
    );
    expect(quiz.filter((x) => x.id === "m900")).toHaveLength(1);
    expect(quiz).toHaveLength(3);
  });

  it(`쓸 만한 말이 ${QUIZ_RULES.minQuestions}개보다 적으면 퀴즈를 만들지 않는다`, () => {
    const quiz = buildQuiz(reportOf([section("가람", [q("가람", "다들 내일 몇 시에 와")]), section("나래", [q("나래", "오늘 저녁 뭐 먹을까")])]), statsOf({ 가람: 30, 나래: 20 }));
    expect(quiz).toEqual([]);
  });

  it("두 사람 방은 보기가 둘이다", () => {
    const quiz = buildQuiz(
      reportOf([
        section("가람", [q("가람", "다들 내일 몇 시에 와"), q("가람", "오늘은 내가 예약할게")]),
        section("나래", [q("나래", "오늘 저녁 뭐 먹을까"), q("나래", "사진 잘 나왔다 진짜")]),
      ]),
      statsOf({ 가람: 30, 나래: 20 }),
    );
    expect(quiz).toHaveLength(4);
    for (const item of quiz) expect([...item.options].sort()).toEqual(["가람", "나래"]);
  });

  it("오답 보기는 문제에 나오는 사람과 메시지가 많은 사람 중에서 고른다(거의 말 안 한 사람은 보기로 내지 않는다)", () => {
    const byPerson: Record<string, number> = { 가람: 900, 나래: 800, 다솜: 700, 라온: 600, 마루: 500, 바다: 400, 사랑: 300, 아라: 1 };
    const quiz = buildQuiz(
      reportOf([
        section("가람", [q("가람", "다들 내일 몇 시에 와"), q("가람", "오늘은 내가 예약할게")]),
        section("나래", [q("나래", "오늘 저녁 뭐 먹을까"), q("나래", "사진 잘 나왔다 진짜")]),
      ]),
      statsOf(byPerson),
    );
    expect(quiz.length).toBeGreaterThan(0);
    const offered = new Set(quiz.flatMap((x) => x.options));
    expect(offered.has("아라")).toBe(false);
    for (const item of quiz) expect(item.options).toHaveLength(QUIZ_RULES.maxOptions);
  });

  it("한 사람뿐인 통계면 퀴즈가 없다", () => {
    const quiz = buildQuiz(
      reportOf([section("가람", [q("가람", "다들 내일 몇 시에 와"), q("가람", "오늘은 내가 예약할게"), q("가람", "주말에 뭐 해 다들")])]),
      statsOf({ 가람: 30 }),
    );
    expect(quiz).toEqual([]);
  });
});

describe("기록 문제(v3.18)", () => {
  const clone = (): ChatStats => structuredClone(demoStats);
  const ids = (stats: ChatStats) => statSources(stats).flat().map((s) => s.id);

  it("후보는 공유 화면의 칭호·버릇 표·단짝 지도·대화 지분 카드와 같은 사람이다(베프 페어는 뺀다)", () => {
    const [titles, habits, partners, share] = statSources(demoStats);
    const cards = titleCards(demoStats).filter((c) => c.key !== "bff");
    expect(titles.map((t) => [t.id, t.answer, t.label, t.detail])).toEqual(cards.map((c) => [`title:${c.key}`, c.winner, c.title, c.value]));
    const table = habitTable(demoStats);
    expect(habits.map((h) => h.answer)).toEqual(table.tops.map((top) => table.rows[top].name));
    expect(partners.map((p) => [p.answer, p.exclude])).toEqual(partnerCardRows(demoStats).map((r) => [r.partner, r.name]));
    expect(share.map((s) => s.answer)).toEqual([shareRows(demoStats)[0].name]);
  });

  it("데모 퀴즈의 기록 문제 4개는 칭호·버릇·단짝·지분에서 하나씩이고, 정답은 그 후보의 정답이다", () => {
    const quiz = statsIn(buildQuiz(demoReport, demoStats));
    expect(quiz.map((x) => x.id.split(":")[0]).sort()).toEqual(["habit", "partner", "share", "title"]);
    const answerOf = new Map(statSources(demoStats).flat().map((s) => [s.id, s.answer]));
    for (const item of quiz) {
      expect(item.answer).toBe(answerOf.get(item.id));
      expect(item.options).toContain(item.answer);
      expect(new Set(item.options).size).toBe(item.options.length);
      expect(item.options).toHaveLength(QUIZ_RULES.maxOptions);
      for (const text of [item.ask, item.label, item.hint, item.detail, item.emoji]) expect(text).not.toBe("");
    }
  });

  it("단짝 문제의 보기에는 물어보는 사람(A에게 …)이 없다", () => {
    const partner = statsIn(buildQuiz(demoReport, demoStats)).find((x) => x.id.startsWith("partner:"))!;
    const asked = partner.label.replace(/에게 가장 많이 답해 주는 사람$/, "");
    expect(Object.keys(demoStats.byPerson)).toContain(asked);
    expect(partner.options).not.toContain(asked);
  });

  it("첫 문제는 인용이고, 기록 문제는 인용 사이사이에 끼운다", () => {
    const kinds = buildQuiz(demoReport, demoStats).map((x) => x.kind);
    expect(kinds[0]).toBe("quote");
    for (let i = 1; i < kinds.length; i++) expect(kinds[i] === "stat" && kinds[i - 1] === "stat", `문제 ${i + 1}`).toBe(false);
  });

  it("버릇 표에서 1위와 같은 %가 보이는 사람이 있으면 그 버릇은 내지 않는다", () => {
    const s = clone();
    s.habits!.철수.tilde = Math.round((s.habits!.영희.tilde / s.style!.영희.texts) * s.style!.철수.texts);
    const table = habitTable(s);
    const col = table.columns.findIndex((c) => c.key === "tilde");
    const shown = table.rows.map((r) => r.values[col]);
    expect(shown.filter((v) => v === shown[table.tops[col]]).length).toBeGreaterThan(1);
    expect(ids(s)).not.toContain("habit:tilde");
    expect(ids(demoStats)).toContain("habit:tilde");
  });

  it("대화 지분 1·2위의 메시지 수가 같으면 지분 문제는 없다", () => {
    const s = clone();
    s.byPerson.영희 = s.byPerson.민지;
    expect(ids(s)).not.toContain("share");
    expect(ids(demoStats)).toContain("share");
  });

  it("단짝 답한 횟수가 같은 2위가 있으면 그 사람의 단짝 문제는 없다", () => {
    const s = clone();
    const row = s.replyPairs!.민지;
    const [top] = Object.entries(row).sort((a, b) => b[1] - a[1]);
    const other = Object.keys(row).find((name) => name !== top[0])!;
    row[other] = top[1];
    const labels = statSources(s)[2].map((p) => p.label);
    expect(labels.some((l) => l.startsWith("민지에게"))).toBe(false);
    expect(statSources(demoStats)[2].some((p) => p.label.startsWith("민지에게"))).toBe(true);
  });

  it("두 사람 방에는 단짝 문제가 없다(물어보는 사람을 빼면 보기가 하나뿐)", () => {
    expect(statSources(demoStats, new Set(["민지", "영희"]))[2]).toEqual([]);
  });

  it(`인용이 ${QUIZ_RULES.minQuestions}개보다 적어도 기록 문제와 합쳐 ${QUIZ_RULES.minQuestions}문제가 넘으면 퀴즈가 있다`, () => {
    const quiz = buildQuiz(reportOf([section("민지", [q("민지", "다들 내일 몇 시에 와")])]), demoStats);
    expect(quotesOf(quiz)).toHaveLength(1);
    expect(statsIn(quiz)).toHaveLength(QUIZ_RULES.maxStatQuestions);
    expect(quiz[0].kind).toBe("quote");
  });
});

describe("quizVerdict", () => {
  it.each([
    [10, 10, "이 방 CCTV"],
    [8, 10, "찐친 인증"],
    [5, 10, "성실한 단톡러"],
    [2, 10, "알림 꺼 둔 사람"],
    [1, 10, "이 방 처음 와 봤죠?"],
    [0, 3, "이 방 처음 와 봤죠?"],
    [3, 3, "이 방 CCTV"],
  ])("%i / %i → %s", (score, total, title) => {
    expect(quizVerdict(score, total).title).toBe(title);
  });

  it("칭호마다 이모지와 한 줄이 있다", () => {
    for (const score of [0, 2, 5, 8, 10]) {
      const v = quizVerdict(score, 10);
      expect(v.emoji).not.toBe("");
      expect(v.line).not.toBe("");
    }
  });
});
