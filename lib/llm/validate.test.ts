import { describe, expect, it } from "vitest";
import type { ChatMessage } from "@/lib/parse/parse";
import { buildPayload, payloadIndex } from "@/lib/payload/build";
import { resolveStat } from "@/lib/stats/paths";
import { memberCodes } from "@/lib/payload/build";
import type { Tone } from "./concepts";
import type { Report } from "./schema";
import { ordinalOf, PERSONA_TITLE_MIN, RELINK_NEAR, REPEAT_RULES, repeatedPhrases, sortByOrdinal, validateReport } from "./validate";

/** KST 벽시계 → UTC epoch ms */
const kst = (d: number, h: number, mi: number) => Date.UTC(2026, 9, d, h, mi) - 9 * 3_600_000;

/** 2026-10-01~03 저녁마다 철수·민지(표시 이름)가 네 번 주고받는 대화. id는 0부터, 하루 4개 */
function fixture(other = "철수", me = "민지") {
  const rows: [string, number, string][] = [];
  for (let d = 1; d <= 3; d++) {
    rows.push(
      [other, kst(d, 20, 0), "오늘 뭐해?"],
      [me, kst(d, 20, 5), "집에서 쉬는 중 ㅋㅋ"],
      [other, kst(d, 20, 6), "영화 볼래?\n내일 저녁"],
      [me, kst(d, 20, 10), "좋아!"],
    );
  }
  const messages: ChatMessage[] = rows.map(([sender, ts, text], id) => ({ id, ts, sender, kind: "text", text, line: id + 1 }));
  const p = buildPayload({ messages, tone: "fact", concept: "couple", kind: "pair", tokenBudget: 1_000_000, tokensPerChar: 1 });
  return { idx: payloadIndex(p), stats: p.stats, members: p.members };
}
const { idx, stats, members } = fixture();

type Section = Report["sections"][number];
type Paragraph = Section["paragraphs"][number];
const para = (key: string, text: string, evidence_ids: string[] = []): Paragraph => ({ key, text, evidence_ids });
const ev = (id: string, msg_id: string, quote: string) => ({ id, msg_id, quote });
const sec = (title: string, paragraphs: Paragraph[], evidence: Section["evidence"] = [], about = "pair", part = "nag_room"): Section => ({
  part,
  icon: "🌙",
  title,
  about,
  paragraphs,
  evidence,
  persona: null,
});
const report = (sections: Section[], extra: Partial<Report> = {}): Report => ({
  safety: { flag: "none" },
  declined_topics: [],
  reading_notes: [{ range: "10-01~10-03", note: "사흘 동안 저녁마다 이야기했다" }],
  headline: "저녁 8시의 대화",
  dek: "사흘 동안의 흐름",
  chemistry: null,
  relationship: null,
  recap: null,
  sections,
  ...extra,
});
const run = (raw: unknown, truncated = false, tone: Tone = "fact") =>
  validateReport(raw, idx, stats, { truncated, tone, members });

describe("validateReport", () => {
  it("정상이면 done이고 근거에 sender·at이 채워진다", () => {
    const raw = report([
      sec("저녁의 리듬", [para("p1", "민지는 저녁마다 짧게 답했어요", ["e1"])], [ev("e1", "m1", "쉬는 중")]),
    ]);
    const r = run(raw);
    expect(r.status).toBe("done");
    expect(r.dropped).toMatchObject({ paragraphs: 0, evidence: 0 });
    expect(r.content?.sections[0].evidence).toEqual([
      { id: "e1", msg_id: "m1", quote: "쉬는 중", sender: "민지", at: "2026-10-01T20:05:00+09:00" },
    ]);
    expect(r.content?.headline).toBe("저녁 8시의 대화");
    expect(r.content?.reading_notes).toEqual(raw.reading_notes);
  });

  it("모델이 글에 쓴 비밀번호는 저장 전에 가린다(v3.3)", () => {
    const r = run(
      report([sec("현관", [para("p1", "아지트 비번 907315* 얘기를 했어요", [])])], { headline: "도어락 4521# 소동", dek: "비밀번호는 1234입니다" }),
    );
    expect(r.status).toBe("done");
    expect(r.content?.sections[0].paragraphs[0].text).toBe("아지트 비번 [비번] 얘기를 했어요");
    expect(r.content?.headline).toBe("도어락 [비번] 소동");
    expect(r.content?.dek).toBe("비밀번호는 [비번]입니다");
    expect(JSON.stringify(r.content)).not.toMatch(/907315|4521|1234/);
  });

  it("없는 msg_id·본문과 다른 quote·빈 quote는 근거에서 지운다", () => {
    const r = run(
      report([
        sec(
          "근거 검사",
          [para("p1", "저녁에 대화가 몰려요", ["e1", "e2", "e3", "e4"])],
          [ev("e1", "m999", "쉬는 중"), ev("e2", "m1", "학교에서"), ev("e3", "m1", " "), ev("e4", "m1", "집에서")],
        ),
      ]),
    );
    expect(r.content?.sections[0].evidence.map((e) => e.id)).toEqual(["e4"]);
    expect(r.content?.sections[0].paragraphs[0].evidence_ids).toEqual(["e4"]);
    expect(r.dropped).toMatchObject({ paragraphs: 0, evidence: 3 });
  });

  it("줄바꿈(⏎)이 든 본문은 줄바꿈으로 비교하고 저장한다", () => {
    const r = run(
      report([
        sec(
          "영화",
          [para("p1", "철수가 영화를 제안했어요", ["e1", "e2"])],
          [ev("e1", "m2", "영화 볼래?\n내일"), ev("e2", "m6", "볼래? ⏎ 내일 저녁")],
        ),
      ]),
    );
    expect(r.content?.sections[0].evidence.map((e) => e.quote)).toEqual(["영화 볼래?\n내일", "볼래?\n내일 저녁"]);
  });

  it("금지 문장이 든 문단은 지운다", () => {
    const r = run(
      report([
        sec("마음", [para("p1", "저녁에 대화가 몰려요"), para("p2", "철수는 게이가 분명해요"), para("p3", "주말엔 조용해요")]),
      ]),
    );
    expect(r.content?.sections[0].paragraphs.map((p) => p.text)).toEqual(["저녁에 대화가 몰려요", "주말엔 조용해요"]);
    expect(r.dropped.paragraphs).toBe(1);
    expect(r.status).toBe("partial"); // 3개 중 1개 = 33%
  });

  it("10개 중 4개가 지워지면 partial", () => {
    const paragraphs = Array.from({ length: 10 }, (_, i) =>
      para(`p${i + 1}`, i < 4 ? `그냥 죽어 버려라 ${i}` : `저녁 대화가 이어져요 ${i}`),
    );
    const r = run(report([sec("열 문단", paragraphs)]));
    expect(r.status).toBe("partial");
    expect(r.dropped.paragraphs).toBe(4);
    expect(r.content?.sections[0].paragraphs).toHaveLength(6);
  });

  it("10개 중 2개만 지워지면 done", () => {
    const paragraphs = Array.from({ length: 10 }, (_, i) =>
      para(`p${i + 1}`, i < 2 ? `여자라서 그래요 ${i}` : `저녁 대화가 이어져요 ${i}`),
    );
    expect(run(report([sec("열 문단", paragraphs)])).status).toBe("done");
  });

  it("{{stat:경로}}: 풀리는 경로는 유지, 없는 경로·모르는 자리표시자는 문단 제거", () => {
    expect(resolveStat("monthly.2026-10.replyMedianMs.민지", stats)).not.toBeNull();
    const r = run(
      report([
        sec("숫자", [
          para("p1", "민지의 10월 답장 간격은 {{stat:monthly.2026-10.replyMedianMs.민지}}였어요"),
          para("p2", "민지의 9월 답장 간격은 {{stat:monthly.2026-09.replyMedianMs.민지}}였어요"),
          para("p3", "대화는 모두 {{stat:total}}개예요 {{name}}"),
          para("p4", "철수는 {{stat:byPerson.영희}}개"),
        ]),
      ]),
    );
    expect(r.content?.sections[0].paragraphs.map((p) => p.key)).toEqual(["p1"]);
  });

  // v2.2: 사람 근거는 섹션 단위다. 사람을 다루는 섹션에 남은 근거 인용이나 풀리는 자리표시자가 하나라도 있으면 된다
  it("사람 섹션에 남은 근거 인용이 하나라도 있으면 근거를 달지 않은 사람 문단도 남는다", () => {
    const r = run(
      report([
        sec(
          "민지",
          [
            para("p1", "민지는 저녁마다 짧게 답했어요"),
            para("p2", "웃음이 많아요", ["e1"]),
            para("p3", "대답보다 질문이 먼저 나오는 날도 있었어요"),
          ],
          [ev("e1", "m1", "ㅋㅋ")],
          "민지",
        ),
      ]),
    );
    expect(r.status).toBe("done");
    expect(r.content?.sections[0].paragraphs.map((p) => [p.key, p.evidence_ids])).toEqual([
      ["p1", []],
      ["p2", ["e1"]],
      ["p3", []],
    ]);
  });

  // v2.5: 근거를 달았는데 원문과 맞는 것이 하나도 없는 문단도 남긴다(근거 id만 빠진다). v2.2 Fix 1까지는 지웠다
  it("원문과 맞는 근거가 하나도 없는 문단(가짜 근거만 단 문단)도 남고 근거 id만 빠진다", () => {
    const r = run(
      report([
        sec(
          "근거",
          [
            para("p1", "철수는 늘 먼저 물었어요", ["e1"]),
            para("p2", "저녁 8시에 대화가 몰려요", ["e1"]),
            para("p3", "민지의 답은 짧고 빨랐어요", ["e2"]),
            para("p4", "민지는 웃음이 많아요", ["e1", "e2"]),
          ],
          [ev("e1", "m999", "없는 메시지"), ev("e2", "m3", "좋아!")],
        ),
      ]),
    );
    expect(r.content?.sections[0].paragraphs.map((p) => [p.key, p.text, p.evidence_ids])).toEqual([
      ["p1", "철수는 늘 먼저 물었어요", []],
      ["p2", "저녁 8시에 대화가 몰려요", []],
      ["p3", "민지의 답은 짧고 빨랐어요", ["e2"]],
      ["p4", "민지는 웃음이 많아요", ["e2"]],
    ]);
    expect(r.content?.sections[0].evidence.map((e) => e.id)).toEqual(["e2"]);
    expect(r.dropped).toMatchObject({ paragraphs: 0, evidence: 1 });
    expect(r.status).toBe("done");
  });

  it("v2.5: 문단 안 큰따옴표 인용이 원문과 안 맞으면 문단은 남기고 그 따옴표만 뗀다(제목·headline·dek도)", () => {
    const r = run(
      report([
        sec(
          "민지",
          [
            para("p1", "민지는 \"집에서 쉬는 중\"이라고 답했어요", ["e1"]),
            para("p2", "철수는 “영화 볼래? ⏎ 내일 저녁”이라고 물었어요"),
            para("p3", "민지는 \"나는 철수가 제일 좋아\"라고 했어요", ["e1"]),
            para("p4", "철수는 “내일 꼭 만나자”라고 했어요"),
            para("p5", "답은 늘 \"좋아\"였고, 별명은 '저녁 8시 담당'이에요"),
          ],
          [ev("e1", "m1", "쉬는 중")],
          "민지",
        ),
      ], { headline: "\"철수 사랑해\"의 방", dek: "\"오늘 뭐해?\"로 시작하는 저녁" }),
    );
    expect(r.content?.sections[0].paragraphs.map((p) => p.text)).toEqual([
      "민지는 \"집에서 쉬는 중\"이라고 답했어요",
      "철수는 “영화 볼래? 내일 저녁”이라고 물었어요",
      "민지는 나는 철수가 제일 좋아라고 했어요",
      "철수는 내일 꼭 만나자라고 했어요",
      "답은 늘 \"좋아\"였고, 별명은 '저녁 8시 담당'이에요",
    ]);
    expect(r.dropped.paragraphs).toBe(0);
    expect(r.status).toBe("done");
    // 제목·headline·dek의 지어낸 인용도 따옴표만 뗀다
    expect(r.content?.headline).toBe("철수 사랑해의 방");
    expect(r.content?.dek).toBe("\"오늘 뭐해?\"로 시작하는 저녁");
    expect(r.content?.checks).toMatchObject({ unquoted: 3, dropped_by: {} });
  });

  it("Fix 2: 작은따옴표+토씨('…'라고)·둥근 작은따옴표·낫표·겹낫표 인용도 원문과 대 본다. 토씨 없는 별명과 '…'이라고 부르는 별명은 남는다", () => {
    const texts = [
      "민지는 '나 철수 진짜 싫어'라고 했다.",
      "민지는 ‘나 철수 진짜 싫어’라고 했다.",
      "민지는 「나 철수 진짜 싫어」라고 했다.",
      "민지는 『나 철수 진짜 싫어』라고 했다.",
      "민지는 '나 철수 진짜 싫어' 하고 웃었다.",
      "민지는 '싫어'이라며 돌아섰다.",
      // 원문에 있는 말은 따옴표 모양과 상관없이 남는다
      "민지는 '집에서 쉬는 중'이라고 답했다.",
      "민지는 ‘쉬는 중’이라고 답했다.",
      "민지는 「좋아!」 하고 답했다.",
      // 토씨 없는 작은따옴표는 별명·상 이름이다
      "민지의 별명은 '저녁 8시 담당'이고 '심야 라디오상' 수상자다.",
      "그래서 민지는 '선톡왕'이라고 불린다.",
    ];
    const r = run(report([sec("민지", texts.map((t, i) => para(`p${i + 1}`, t, ["e1"])), [ev("e1", "m1", "쉬는 중")], "민지")]));
    expect(r.status).toBe("done");
    // 원문과 안 맞는 여섯은 따옴표 문자만 떼어 서술로 남는다
    expect(r.content?.sections[0].paragraphs.map((p) => p.text)).toEqual([
      "민지는 나 철수 진짜 싫어라고 했다.",
      "민지는 나 철수 진짜 싫어라고 했다.",
      "민지는 나 철수 진짜 싫어라고 했다.",
      "민지는 나 철수 진짜 싫어라고 했다.",
      "민지는 나 철수 진짜 싫어 하고 웃었다.",
      "민지는 싫어이라며 돌아섰다.",
      ...texts.slice(6),
    ]);
    expect(r.dropped.paragraphs).toBe(0);
    expect(r.content?.checks?.unquoted).toBe(6);
  });

  it("Fix 2: 인용 길이 하한이 없다. 지어낸 짧은 말(\"사랑해\"·\"싫어\")은 따옴표를 떼고 원문에 있는 짧은 말(\"좋아\"·\"ㅋㅋ\")은 그대로. 빈 따옴표는 건너뛴다", () => {
    const texts = [
      "민지는 \"사랑해\"라고 했다.",
      "민지는 \"싫어\"라고 했다.",
      "민지는 \"좋아\"라고 했다.",
      "민지는 \"ㅋㅋ\"로 답했다.",
      "철수의 빈 말풍선 \" \"도 있었다.",
    ];
    const r = run(report([sec("민지", texts.map((t, i) => para(`p${i + 1}`, t, ["e1"])), [ev("e1", "m1", "쉬는 중")], "민지")], { dek: "\"미안해\"가 없는 방" }));
    expect(r.content?.sections[0].paragraphs.map((p) => p.text)).toEqual(["민지는 사랑해라고 했다.", "민지는 싫어라고 했다.", ...texts.slice(2)]);
    expect(r.content?.dek).toBe("미안해가 없는 방");
  });

  it("Fix 3: '…' 뒤의 라는·란·라던·라 했다·고 했다·했다·면서, 캐치프레이즈는 '…'다, 《…》·〈…〉·＂…＂도 인용이다. 부르다·불리다 밖의 부·불 동사는 빼 주지 않는다", () => {
    const fake = "나 철수 진짜 싫어";
    const dropped = [
      `민지는 '${fake}'라는 말을 남겼다.`,
      `민지는 '${fake}'란 말만 했다.`,
      `민지가 '${fake}'라던 그날이었다.`,
      `민지는 '${fake}'라 했다.`,
      `민지는 '${fake}'고 했다.`,
      `민지는 '${fake}' 했다.`,
      `민지는 '${fake}'면서 웃었다.`,
      `민지는 '${fake}'라고 부탁했다.`,
      `민지는 '${fake}'라고 불평했다.`,
      `민지의 캐치프레이즈는 '${fake}'다.`,
      `민지는 《${fake}》라고 했다.`,
      `민지는 〈${fake}〉라고 했다.`,
      `민지는 ＂${fake}＂라고 했다.`,
    ];
    const kept = [
      "그래서 민지는 '선톡왕'이라고 불린다.",
      "민지는 '선톡왕'이라 불린다.",
      "민지에게는 '선톡왕'이라는 별명이 붙었다.",
      "민지는 '선톡왕'이라서 늘 먼저 말을 건다.",
      "민지는 '선톡왕'과 '심야 라디오상'을 받았다.",
      "MC는 이 장면을 '대답 대신 증거 제출'이라고 이름 붙였다.",
      "민지는 '집에서 쉬는 중'이라는 말로 답했다.",
      "민지의 말버릇은 '좋아!'다.",
    ];
    const texts = [...dropped, ...kept];
    const r = run(report([sec("민지", texts.map((t, i) => para(`p${i + 1}`, t, ["e1"])), [ev("e1", "m1", "쉬는 중")], "민지")]));
    // 인용으로 본 '…'·《…》 등은 원문과 안 맞아 따옴표만 떼어지고, 별명·이름 붙이기와 원문에 있는 말은 그대로다
    const unquoted = (t: string) => t.replace(/['《》〈〉＂]/g, "");
    expect(r.content?.sections[0].paragraphs.map((p) => p.text)).toEqual([...dropped.map(unquoted), ...kept]);
    expect(r.dropped.paragraphs).toBe(0);
    expect(r.content?.checks?.unquoted).toBe(dropped.length);
  });

  it("Fix 3: 인용이 든 문장에 멤버 이름이 나오면 그 멤버가 보낸 말이어야 한다. 이름이 없으면 누구의 말이든 원문에 있으면 된다", () => {
    const texts = [
      // 민지가 보낸 말을 철수의 말로 옮겼다
      "철수는 \"집에서 쉬는 중\"이라고 했다.",
      "민지는 \"영화 볼래?\"라고 물었다.",
      "철수의 캐치프레이즈는 '좋아!'다.",
      // 말한 사람이 맞다
      "민지는 \"집에서 쉬는 중\"이라고 했다.",
      "철수는 \"영화 볼래?\"라고 물었다.",
      // 한 문장에 두 사람: 둘 중 누구의 말이든 된다
      "철수가 \"오늘 뭐해?\"라고 묻자 민지는 \"좋아!\"라고 답했다.",
      // 듣는 사람(에게·를)으로만 나온 이름은 말한 사람으로 보지 않는다
      "철수에게 돌아온 답은 \"좋아!\"였다.",
      // 인용 속 이름·물음표는 말한 사람·문장 경계가 아니다
      "저녁마다 \"오늘 뭐해?\"가 온다. 그다음은 늘 민지 차례다.",
    ];
    const r = run(
      report([sec("민지", texts.map((t, i) => para(`p${i + 1}`, t, ["e1"])), [ev("e1", "m1", "쉬는 중")], "민지")], {
        headline: "민지의 \"오늘 뭐해?\"",
        dek: "철수의 \"오늘 뭐해?\"로 여는 저녁",
      }),
    );
    expect(r.content?.sections[0].paragraphs.map((p) => p.text)).toEqual([
      "철수는 집에서 쉬는 중이라고 했다.",
      "민지는 영화 볼래?라고 물었다.",
      "철수의 캐치프레이즈는 좋아!다.",
      ...texts.slice(3),
    ]);
    expect(r.dropped.paragraphs).toBe(0);
    expect(r.content?.headline).toBe("민지의 오늘 뭐해?");
    expect(r.content?.dek).toBe("철수의 \"오늘 뭐해?\"로 여는 저녁");
  });

  it("v3.7.1 사람 섹션에서 앞 인용을 받아치는(…하면·…하자) 뒤 인용은 둘레에 이름이 없으면 주인의 말도 된다. 나열·하더니·인용 하나는 예전대로 문장의 이름만", () => {
    const texts = [
      // 앞 인용은 철수의 말, 받아치는 뒤 인용은 이 섹션 주인(민지)의 말: 둘 다 남는다(예전엔 뒤 인용도 철수의 말과 대 봐서 뗐다)
      "철수가 \"오늘 뭐해?\" 하면 늘 \"좋아!\"로 받는다.",
      // 나열·하더니로 이은 인용은 문장의 이름(철수)만 본다: 주인의 말을 철수의 말로 옮겼으니 뗀다
      "철수는 \"오늘 뭐해?\", \"좋아!\"를 하루에도 몇 번씩 보낸다.",
      "철수는 \"오늘 뭐해?\"라고 하더니 \"좋아!\"라고 했다.",
      // 두 사람이 나오는 문장은 예전대로 둘 중 누구의 말이든 된다(뒤 인용 앞에 민지가 있어도 철수의 말이면 남는다)
      "철수는 \"오늘 뭐해?\"라고 묻고, 민지가 답이 없자 \"영화 볼래?\"라고 했다.",
      // 인용이 하나인 문장은 예전(Fix 3)과 같다
      "철수는 \"좋아!\"라고 했다.",
    ];
    const person = run(report([sec("민지", texts.map((t, i) => para(`p${i + 1}`, t, ["e1"])), [ev("e1", "m1", "쉬는 중")], "민지")]));
    expect(person.content?.sections[0].paragraphs.map((p) => p.text)).toEqual([
      texts[0],
      "철수는 \"오늘 뭐해?\", 좋아!를 하루에도 몇 번씩 보낸다.",
      "철수는 \"오늘 뭐해?\"라고 하더니 좋아!라고 했다.",
      texts[3],
      "철수는 좋아!라고 했다.",
    ]);
    expect(person.content?.checks?.unquoted).toBe(3);
    // 방 전체(pair) 섹션에는 주인이 없다: 받아치는 뒤 인용도 문장의 이름(철수)과 대 본다
    const pair = run(report([sec("저녁", [para("p1", texts[0], ["e1"]), para("p2", texts[3], ["e1"])], [ev("e1", "m1", "쉬는 중")])]));
    expect(pair.content?.sections[0].paragraphs.map((p) => p.text)).toEqual(["철수가 \"오늘 뭐해?\" 하면 늘 좋아!로 받는다.", texts[3]]);
    expect(pair.content?.checks?.unquoted).toBe(1);
  });

  it("report-28 사람 섹션에서 '<다른 멤버>가 …하면·…하자·…할 때 \"…\"'의 인용은 이음 뒤로 이름이 없으면 주인의 말도 된다(report-26·27 실측)", () => {
    const texts = [
      // 이름(철수)은 앞 장면의 사람이고 인용은 섹션 주인(민지)의 말이다: 남는다(예전엔 철수의 말과 대 봐서 뗐다)
      "철수가 영화 얘기를 꺼내면 \"좋아!\" 하고 받는다.",
      "철수가 잠수를 타자 \"집에서 쉬는 중\"으로 끝낸다.",
      "철수가 흔들릴 때 \"좋아!\" 같은 말을 던진다.",
      "철수가 물을 때마다 \"좋아!\"로 답한다.",
      // 이음이 없거나(혼자·…다고는 이음이 아니다), 이음 뒤에 이름이 다시 나오면 예전대로 문장의 이름(철수)과 대 본다: 민지의 말이니 뗀다
      "철수가 \"좋아!\" 하고 받는다.",
      "철수는 혼자 \"좋아!\"라고 했다.",
      "철수는 피곤하다고 \"좋아!\"라고 했다.",
      "영화 얘기가 나오면 철수는 \"좋아!\"라고 한다.",
    ];
    const person = run(report([sec("민지", texts.map((t, i) => para(`p${i + 1}`, t, ["e1"])), [ev("e1", "m1", "쉬는 중")], "민지")]));
    const unquoted = (t: string) => t.replace(/"/g, "");
    expect(person.content?.sections[0].paragraphs.map((p) => p.text)).toEqual([...texts.slice(0, 4), ...texts.slice(4).map(unquoted)]);
    expect(person.content?.checks?.unquoted).toBe(4);
    // 방 전체 섹션에는 주인이 없다: 예전대로 문장의 이름(철수)과 대 본다
    const pair = run(report([sec("저녁", [para("p1", texts[0], ["e1"])], [ev("e1", "m1", "쉬는 중")])]));
    expect(pair.content?.sections[0].paragraphs[0].text).toBe(unquoted(texts[0]));
  });

  it("자리표시자만 있는 사람 섹션도 남는다(섹션 어디든 하나)", () => {
    const r = run(
      report([sec("민지", [para("p1", "민지는 저녁마다 짧게 답했어요"), para("p2", "답장은 {{stat:replyMedianMs.민지}} 안에 왔어요")], [], "민지")]),
    );
    expect(r.content?.sections[0].paragraphs).toHaveLength(2);
  });

  // v2.5: 근거 없는 사람 문단(ungrounded)을 지우지 않는다. v2.2~v2.4는 섹션째 또는 이름이 든 문단을 지웠다
  it("근거도 자리표시자도 없는 사람 섹션도 남는다. 원문과 안 맞는 근거는 근거 id만 빠진다", () => {
    const r = run(
      report([
        sec("철수", [para("p1", "질문을 자주 했어요"), para("p2", "저녁에 자주 보였어요")], [], "철수"),
        sec(
          "방",
          [para("p1", "저녁 8시에 대화가 몰려요"), para("p2", "철수가 늘 먼저 물었어요", ["e1"]), para("p3", "주말엔 조용해요")],
          [ev("e1", "m999", "없는 메시지")],
          "group",
        ),
      ]),
    );
    expect(r.content?.sections.map((s) => s.title)).toEqual(["철수", "방"]);
    expect(r.content?.sections[0].paragraphs).toHaveLength(2);
    expect(r.content?.sections[1].paragraphs.map((p) => [p.key, p.text, p.evidence_ids])).toEqual([
      ["p1", "저녁 8시에 대화가 몰려요", []],
      ["p2", "철수가 늘 먼저 물었어요", []],
      ["p3", "주말엔 조용해요", []],
    ]);
    expect(r.dropped).toMatchObject({ paragraphs: 0, evidence: 1 });
    expect(r.status).toBe("done");
  });

  const evidence = (prefix: string, n: number) =>
    Array.from({ length: n }, (_, i) => ev(`${prefix}${i + 1}`, `m${i % 12}`, idx.get(`m${i % 12}`)!.text.split(" ⏎ ")[0]));
  const ids = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);

  it("근거는 리포트 전체에서 30개까지, 앞 섹션부터 센다", () => {
    const r = run(
      report([
        sec("앞", [para("p1", "저녁 대화가 이어져요", ids("a", 20))], evidence("a", 20)),
        sec("뒤", [para("p1", "주말 대화가 길어요", ids("b", 20))], evidence("b", 20)),
      ]),
    );
    expect(r.content?.sections[0].evidence).toHaveLength(20);
    expect(r.content?.sections[1].evidence.map((e) => e.id)).toEqual(ids("b", 10));
    expect(r.content?.sections[1].paragraphs[0].evidence_ids).toEqual(ids("b", 10));
    expect(r.dropped.evidence).toBe(10);
  });

  it("몫이 다 떨어져 근거 카드를 못 단 사람 섹션도 원문과 맞은 근거를 단 문단은 남는다(카드만 빠진다)", () => {
    const r = run(
      report([
        sec("앞", [para("p1", "저녁 대화가 이어져요", ids("a", 30))], evidence("a", 30)),
        sec("민지", [para("p1", "민지는 짧게 답했어요", ["b1"]), para("p2", "민지는 저녁마다 보였어요")], evidence("b", 1), "민지"),
        sec("철수", [para("p1", "철수는 질문을 자주 했어요")], [], "철수"),
      ]),
    );
    expect(r.content?.sections.map((s) => [s.title, s.evidence.length, s.paragraphs.length])).toEqual([
      ["앞", 30, 1],
      ["민지", 0, 2],
      ["철수", 0, 1],
    ]);
    expect(r.content?.sections[1].paragraphs.map((p) => p.evidence_ids)).toEqual([[], []]);
  });

  it("마무리 구성 섹션 몫: 앞 섹션이 30개를 다 쓰려 해도 마무리 섹션이 쓰는 근거 2개는 남겨 둔다", () => {
    const r = run(
      report([
        sec("카드", [para("p1", "민지는 저녁마다 짧게 답했어요", ids("a", 30))], evidence("a", 30), "민지", "nag_cards"),
        sec("마지막 한마디", [para("p1", "민지, 철수. 저녁 8시는 이제 둘의 시간이다", ["e1", "e2", "e3"])], evidence("e", 3), "pair", "nag_last"),
      ]),
    );
    expect(r.content?.sections.map((s) => [s.part, s.evidence.length])).toEqual([
      ["nag_cards", 28],
      ["nag_last", 2],
    ]);
    expect(r.content?.sections[1].paragraphs[0].evidence_ids).toEqual(["e1", "e2"]);
    expect(r.content?.sections.flatMap((s) => s.evidence)).toHaveLength(30);
    // 마무리 섹션이 근거를 쓰지 않으면 몫을 떼어 두지 않는다
    const noClosing = run(
      report([
        sec("카드", [para("p1", "민지는 저녁마다 짧게 답했어요", ids("a", 30))], evidence("a", 30), "민지", "nag_cards"),
        sec("마지막 한마디", [para("p1", "저녁 8시는 이제 둘의 시간이다")], [], "pair", "nag_last"),
      ]),
    );
    expect(noClosing.content?.sections.map((s) => s.evidence.length)).toEqual([30, 0]);
    // 다른 말투에서는 그 말투의 마지막 구성(care_letter)이 몫을 받는다
    const warm = run(
      report([
        sec("사람", [para("p1", "민지는 저녁마다 짧게 답했어요", ids("a", 30))], evidence("a", 30), "민지", "care_people"),
        sec("편지", [para("p1", "민지, 철수. 저녁 8시를 잘 지켜 왔어요", ["e1"])], evidence("e", 1), "pair", "care_letter"),
      ]),
      false,
      "warm",
    );
    expect(warm.content?.sections.map((s) => s.evidence.length)).toEqual([29, 1]);
  });

  it("어느 문단도 쓰지 않는 고아 근거는 상한 전에 버린다: 뒤 섹션이 쓰는 근거가 남는다", () => {
    const r = run(
      report([
        sec("앞", [para("p1", "저녁 대화가 이어져요")], evidence("a", 10)),
        sec("뒤", [para("p1", "철수가 먼저 물었어요", ids("b", 8))], evidence("b", 8)),
      ]),
    );
    expect(r.content?.sections[0].evidence).toEqual([]);
    expect(r.content?.sections[1].evidence.map((e) => e.id)).toEqual(ids("b", 8));
    expect(r.content?.sections[1].paragraphs[0].evidence_ids).toEqual(ids("b", 8));
    expect(r.dropped.evidence).toBe(10);
  });

  it("문단이 모두 지워진 섹션은 빠지고 근거 몫을 쓰지 않는다", () => {
    const r = run(
      report([
        sec("지워짐", [para("p1", "대화의 90%")], [ev("e1", "m1", "쉬는 중")]),
        sec("남음", [para("p1", "저녁 대화가 이어져요", ["e1"])], [ev("e1", "m1", "집에서")]),
      ]),
    );
    expect(r.content?.sections.map((s) => s.title)).toEqual(["남음"]);
    expect(r.dropped).toMatchObject({ paragraphs: 1, evidence: 1 });
  });

  it("headline·dek·섹션 제목·reading_notes의 금지 표현은 비운다", () => {
    const r = run(
      report([sec("철수는 게이다", [para("p1", "저녁 대화가 이어져요")])], {
        headline: "민지가 동성애자인 것 같은 방",
        dek: "여자라서 그렇다",
        reading_notes: [
          { range: "10-01", note: "한 대 때려 줘야 한다" },
          { range: "10-02", note: "저녁 대화" },
        ],
      }),
    );
    expect(r.content?.headline).toBe("");
    expect(r.content?.dek).toBe("");
    expect(r.content?.sections[0].title).toBe("");
    expect(r.content?.reading_notes).toEqual([{ range: "10-02", note: "저녁 대화" }]);
    expect(r.status).toBe("done");
  });

  it("모델 글의 개인정보(전화·링크·계좌·이메일)를 다시 검사한다: 문단은 지우고 headline·dek·제목·메모는 비운다 (PRD 5장 6)", () => {
    const r = run(
      report(
        [
          sec("010-1234-5678로 연락", [
            para("p1", "저녁 대화가 이어져요"),
            para("p2", "번호는 010-9999-8888이에요"),
            para("p3", "minji@example.com으로 보냈어요"),
          ]),
        ],
        {
          headline: "010-1234-5678의 비밀",
          dek: "https://example.com/x 에서 시작",
          reading_notes: [
            { range: "10-01", note: "instagram.com/minji 링크" },
            { range: "10-02", note: "저녁 대화" },
          ],
        },
      ),
    );
    expect(r.content?.headline).toBe("");
    expect(r.content?.dek).toBe("");
    expect(r.content?.sections[0].title).toBe("");
    expect(r.content?.sections[0].paragraphs.map((p) => p.key)).toEqual(["p1"]);
    expect(r.content?.reading_notes).toEqual([{ range: "10-02", note: "저녁 대화" }]);
    expect(r.dropped.paragraphs).toBe(2);
  });

  // 표시 이름이 링크 끝과 같은 영어 낱말(Me·Com …)이어도 풀리는 자리표시자는 개인정보 검사에서 뺀다 (N1)
  it("풀리는 {{stat:…}} 자리표시자 속 표시 이름(Me·Com)은 링크로 보지 않는다. 자리표시자 밖의 개인정보는 그대로 지운다", () => {
    const f = fixture("Com", "Me");
    const r = validateReport(
      report(
        [
          sec("{{stat:byPerson.Me}}개의 메시지", [
            para("p1", "메시지 {{stat:byPerson.Me}}개"),
            para("p2", "10월엔 {{stat:monthly.2026-10.count.Me}}개, 상대는 {{stat:byPerson.Com}}개"),
            para("p3", "{{stat:byPerson.Me}}개, 번호는 010-9999-8888이에요"),
            para("p4", "{{stat:byPerson.Com}}개, minji.github.io 블로그"),
          ]),
        ],
        { headline: "{{stat:share.Me}}만큼 먼저", dek: "{{stat:byPerson.Com}}개의 답장" },
      ),
      f.idx,
      f.stats,
      { truncated: false, tone: "fact", members: f.members },
    );
    expect(r.content?.sections[0].paragraphs.map((p) => p.key)).toEqual(["p1", "p2"]);
    expect(r.content?.sections[0].title).toBe("{{stat:byPerson.Me}}개의 메시지");
    expect(r.content?.headline).toBe("{{stat:share.Me}}만큼 먼저");
    expect(r.content?.dek).toBe("{{stat:byPerson.Com}}개의 답장");
  });

  it("풀리지 않는 자리표시자 속 개인정보는 숨지 않는다: 제목·headline을 비운다", () => {
    const r = run(
      report([sec("{{stat:010-1234-5678}} 연락", [para("p1", "저녁 대화가 이어져요")])], {
        headline: "{{minji@example.com}}",
      }),
    );
    expect(r.content?.sections[0].title).toBe("");
    expect(r.content?.headline).toBe("");
  });

  it("가린 표시([가림:…])가 든 인용·문단은 개인정보로 보지 않는다", () => {
    const r = run(report([sec("가린 것", [para("p1", "[가림:전화]를 주고받았어요")])]));
    expect(r.content?.sections[0].paragraphs).toHaveLength(1);
  });

  it("글자 수를 맞춘다: 너무 긴 headline·dek·제목은 비우고, 너무 긴 문단은 지운다 (PRD 5장 1)", () => {
    const r = run(
      report([sec("가".repeat(61), [para("p1", "저녁 대화가 이어져요"), para("p2", "나".repeat(1201)), para("p3", "다".repeat(1200))])], {
        headline: "다".repeat(81),
        dek: "라".repeat(201),
      }),
    );
    expect(r.content?.headline).toBe("");
    expect(r.content?.dek).toBe("");
    expect(r.content?.sections[0].title).toBe("");
    // v2.3: 문단 상한 1200자(지시 250~400자의 세 배 여유)
    expect(r.content?.sections[0].paragraphs.map((p) => p.text.length)).toEqual([11, 1200]);
  });

  it("icon은 이모지 몇 글자만(글자·숫자가 들면 비운다), about은 pair·group·참여자 이름만(me·모르는 값은 group)", () => {
    const r = run(
      report([
        { ...sec("하나", [para("p1", "저녁 대화가 이어져요")]), icon: "철수는 분명 좋아해요", about: "아무 말" },
        { ...sec("둘", [para("p1", "메시지 {{stat:byPerson.민지}}개")]), icon: "👨‍👩‍👧", about: "민지" },
        { ...sec("셋", [para("p1", "메시지 {{stat:byPerson.민지}}개")]), icon: "🌙", about: "me" },
      ]),
    );
    expect(r.content?.sections.map((x) => [x.icon, x.about])).toEqual([
      ["", "group"],
      ["👨‍👩‍👧", "민지"],
      ["🌙", "group"],
    ]);
  });

  it("about에 범례 기호(A·B)를 쓰면 그 표시 이름으로 바꿔 사람 섹션으로 둔다(리뷰 minor 6)", () => {
    // fixture의 범례: A=철수, B=민지
    const r = run(report([sec("민지", [para("p1", "민지는 저녁마다 짧게 답했어요", ["e1"])], [ev("e1", "m1", "쉬는 중")], "B", "nag_cards")]));
    expect(r.content?.sections[0].about).toBe("민지");
    expect(run(report([sec("방", [para("p1", "저녁 대화가 이어져요")], [], "Z")])).content?.sections[0].about).toBe("group");
  });

  it("part: 그 말투의 구성 키만 남기고 나머지(다른 말투의 키, 예전 컨셉 키)는 빈 글. 섹션 순서는 그대로", () => {
    const body = [para("p1", "저녁 대화가 이어져요")];
    const raw = report(
      ["nag_open", "care_letter", "chronicle", "x"].map((part, i) => sec(`섹션${i}`, body, [], "pair", part)),
    );
    expect(run(raw).content?.sections.map((x) => [x.title, x.part])).toEqual([
      ["섹션0", "nag_open"],
      ["섹션1", ""],
      ["섹션2", ""],
      ["섹션3", ""],
    ]);
    expect(run(raw, false, "warm").content?.sections.map((x) => x.part)).toEqual(["", "care_letter", "", ""]);
  });

  it("같은 섹션의 겹친 문단 키는 p1, p2…로 다시 매기고 evidence_ids는 그대로", () => {
    const r = run(
      report([
        sec(
          "겹침",
          [para("p1", "저녁 대화가 이어져요", ["e1"]), para("p1", "주말 대화가 길어요", ["e2"])],
          [ev("e1", "m1", "쉬는 중"), ev("e2", "m3", "좋아!")],
        ),
      ]),
    );
    expect(r.content?.sections[0].paragraphs).toEqual([
      { key: "p1", text: "저녁 대화가 이어져요", evidence_ids: ["e1"] },
      { key: "p2", text: "주말 대화가 길어요", evidence_ids: ["e2"] },
    ]);
  });

  it("자리표시자 경로 속 범례 기호는 표시 이름으로 바꿔 저장한다", () => {
    const f = fixture("민지", "철수");
    expect(f.members[0]).toBe("민지");
    const [a, b] = memberCodes(f.members);
    const r = validateReport(
      report([sec(`{{stat:byPerson.${b}}}개`, [para("p1", `민지의 지분은 {{stat:share.${a}}}예요`), para("p2", "기호 없는 문단")])], {
        headline: `{{stat:initiations.${a}}}번의 선톡`,
      }),
      f.idx,
      f.stats,
      { truncated: false, tone: "fact", members: f.members },
    );
    expect(r.status).toBe("done");
    expect(r.content?.sections[0].paragraphs[0].text).toBe("민지의 지분은 {{stat:share.민지}}예요");
    expect(r.content?.sections[0].title).toBe("{{stat:byPerson.철수}}개");
    expect(r.content?.headline).toBe("{{stat:initiations.민지}}번의 선톡");
  });

  it("v1 모양 출력(episode·next_teaser, part 없음)도 done이고 저장 내용에 그 키가 없다", () => {
    const { part: _part, ...v1Section } = sec("저녁", [para("p1", "저녁 대화가 이어져요")]);
    const r = run({ episode: 1, ...report([v1Section as Section]), next_teaser: "다음 편: 누가 먼저" });
    expect(r.status).toBe("done");
    expect(r.content).not.toHaveProperty("episode");
    expect(r.content).not.toHaveProperty("next_teaser");
    expect(r.content?.sections[0].part).toBe("");
  });

  it("4구성 중 3구성까지 완결된 truncated는 partial이고 part가 셋", () => {
    const body = [para("p1", "저녁 대화가 이어져요")];
    const r = run(report(["nag_open", "nag_cards", "nag_room"].map((part) => sec(part, body, [], "pair", part))), true);
    expect(r.status).toBe("partial");
    expect(r.content?.sections.map((x) => x.part)).toEqual(["nag_open", "nag_cards", "nag_room"]);
  });

  it("v2.2 분량의 긴 리포트(섹션 10개 × 문단 5개, 인용 30개, 문단마다 근거를 달지 않음)도 지우는 것 없이 done", () => {
    const quotes = ["오늘 뭐해?", "쉬는 중", "영화 볼래?", "좋아!"];
    const long = "저녁이 되면 이 방은 다시 살아난다. 한 사람이 운을 떼면 다른 사람이 곧 받아 이어 간다. 대화는 짧은 말로 시작해 영화 이야기로 번진다. 그리고 늘 같은 말로 끝난다.";
    const sections = Array.from({ length: 10 }, (_, si) =>
      sec(
        si % 2 === 0 ? `민지 편 ${si}` : `철수 편 ${si}`,
        Array.from({ length: 5 }, (_, pi) => para(`p${pi + 1}`, `${si % 2 === 0 ? "민지" : "철수"}의 장면 ${pi}. ${long}`, pi < 3 ? [`e${pi + 1}`] : [])),
        Array.from({ length: 3 }, (_, ei) => ev(`e${ei + 1}`, `m${(si + ei) % 4}`, quotes[(si + ei) % 4])),
        si % 2 === 0 ? "민지" : "철수",
        "nag_cards",
      ),
    );
    const r = run(report(sections));
    expect(r.status).toBe("done");
    expect(r.dropped).toMatchObject({ paragraphs: 0, evidence: 0 });
    expect(r.content?.sections).toHaveLength(10);
    expect(r.content?.sections.flatMap((s) => s.evidence)).toHaveLength(30);
    expect(r.content?.sections.flatMap((s) => s.paragraphs)).toHaveLength(50);
  });

  it("모르는 declined_topics 값은 버리고 편은 살린다(SDK 스키마 변환이 enum을 강제하지 않는다)", () => {
    const raw = { ...report([sec("s", [para("p1", "저녁 대화가 이어져요")])]), declined_topics: ["hate", "health", 3] };
    const r = run(raw);
    expect(r.status).toBe("done");
    expect(r.content?.declined_topics).toEqual(["hate"]);
  });

  it("safety.flag가 none이 아니면 safety", () => {
    const r = run(report([sec("s", [para("p1", "저녁 대화")])], { safety: { flag: "self_harm" } }));
    expect(r).toEqual({ status: "safety", content: null, dropped: { paragraphs: 0, evidence: 0, checks: { relinked: 0, requoted: 0, unquoted: 0, dropped_by: {} } } });
  });

  it("표에 없는 none 아닌 flag도 safety (SDK 스키마 변환이 enum을 강제하지 않는다)", () => {
    for (const flag of ["unknown", "self-harm", "자해", ""]) {
      const r = run(report([sec("s", [para("p1", "저녁 대화")])], { safety: { flag: flag as "none" } }));
      expect(r, flag).toEqual({ status: "safety", content: null, dropped: { paragraphs: 0, evidence: 0, checks: { relinked: 0, requoted: 0, unquoted: 0, dropped_by: {} } } });
    }
  });

  it("safety가 걸린 응답은 다른 필드가 구조 검사에 맞지 않아도 safety", () => {
    const flagged = { safety: { flag: "violence" } };
    // 섹션 모양이 틀렸다
    expect(run({ ...report([sec("s", [para("p1", "저녁 대화")])]), ...flagged, sections: [{ part: 3 }] }).status).toBe("safety");
    // 뒤쪽 필드가 없다(truncated 아님)
    expect(run({ ...flagged }).status).toBe("safety");
    expect(run({ ...flagged, sections: "x" }, true).status).toBe("safety");
  });

  it("flag의 대소문자·앞뒤 공백은 무시한다: ' None '은 none", () => {
    const r = run(report([sec("s", [para("p1", "저녁 대화가 이어져요")])], { safety: { flag: " None " as "none" } }));
    expect(r.status).toBe("done");
    expect(r.content?.safety).toEqual({ flag: "none" });
  });

  it("구조가 틀리면 failed, 완결 섹션이 0개여도 failed", () => {
    expect(run({ headline: "h" }).status).toBe("failed");
    expect(run("not json").status).toBe("failed");
    // flag가 문자열이 아니면 safety 판정을 할 수 없다
    expect(run(report([sec("s", [para("p1", "저녁 대화")])], { safety: { flag: 3 as unknown as "none" } })).status).toBe("failed");
    expect(run({ ...report([sec("s", [para("p1", "저녁 대화")])]), safety: null }).status).toBe("failed");
    expect(run(report([])).status).toBe("failed");
    expect(run(report([sec("s", [para("p1", "확률 99%")])])).content).toBeNull();
  });

  // v2.4: 긴 입력에서 m번호를 잘못 옮겨도 quote가 글자 그대로 든 메시지가 있으면 가장 가까운 번호로 다시 잇는다
  it("relink: msg_id가 틀린 근거는 quote가 든 가장 가까운 메시지로 다시 잇고, 보낸 사람·시각은 그 메시지의 것이다", () => {
    const r = run(
      report([
        sec(
          "민지",
          [para("p1", "민지는 저녁마다 집에서 쉬었다", ["e1"]), para("p2", "약속에는 늘 좋다고 답했다", ["e2"])],
          // e1: 없는 번호, 긴 quote → 전체에서 가장 가까운 m9. e2: m4에는 없지만 가까운 m3(민지)에 있다
          [ev("e1", "m999", "집에서 쉬는 중"), ev("e2", "m4", "좋아!")],
          "민지",
        ),
      ]),
    );
    expect(r.status).toBe("done");
    expect(r.content?.sections[0].evidence).toEqual([
      { id: "e1", msg_id: "m9", quote: "집에서 쉬는 중", sender: "민지", at: "2026-10-03T20:05:00+09:00" },
      { id: "e2", msg_id: "m3", quote: "좋아!", sender: "민지", at: "2026-10-01T20:10:00+09:00" },
    ]);
    expect(r.dropped).toMatchObject({ paragraphs: 0, evidence: 0, checks: { relinked: 2, requoted: 0, dropped_by: {} } });
    expect(r.content?.checks).toEqual({ relinked: 2, requoted: 0, unquoted: 0, dropped_by: {} });
  });

  it(`relink: 짧은 quote는 ${RELINK_NEAR}번 안에서만 찾고, 없으면 근거만 뺀다(v2.5부터 문단은 남는다)`, () => {
    const r = run(
      report([
        sec(
          "근거",
          [para("p1", "저녁 대화가 이어졌다", ["e1"]), para("p2", "주말엔 조용했다")],
          [ev("e1", `m${11 + RELINK_NEAR + 1}`, "좋아!")],
        ),
      ]),
    );
    expect(r.content?.sections[0].paragraphs.map((p) => [p.text, p.evidence_ids])).toEqual([
      ["저녁 대화가 이어졌다", []],
      ["주말엔 조용했다", []],
    ]);
    expect(r.dropped.checks).toEqual({ relinked: 0, requoted: 0, unquoted: 0, dropped_by: { evidence_unmatched: 1 } });
  });

  it("relink: 사람 섹션이면 그 사람이 보낸 메시지를 먼저 고른다(더 가까운 다른 사람 메시지보다)", () => {
    const at = "2026-10-01T20:00:00+09:00";
    const own = new Map([
      ["m10", { sender: "민지", at, text: "오늘 저녁 맛있었다" }],
      ["m20", { sender: "철수", at, text: "오늘 저녁 맛있었다" }],
    ]);
    const r = validateReport(
      report([sec("민지", [para("p1", "민지는 저녁 이야기를 했다", ["e1"])], [ev("e1", "m21", "오늘 저녁 맛있었다")], "민지")]),
      own,
      stats,
      { truncated: false, tone: "fact", members },
    );
    expect(r.content?.sections[0].evidence.map((e) => [e.msg_id, e.sender])).toEqual([["m10", "민지"]]);
  });

  it("checks: 지운 까닭을 센다(숫자만 저장한다)", () => {
    const r = run(
      report([
        sec(
          "까닭",
          [
            para("p1", "저녁 대화가 이어졌다", ["e1"]),
            para("p2", "철수는 게이가 분명해요"),
            para("p3", "민지는 \"나는 철수가 제일 좋아\"라고 했다"),
            para("p4", "대화는 {{stat:nope}}개"),
            para("p5", "이 문단은 근거가 틀렸다", ["e2"]),
            para("p6", ""),
          ],
          [ev("e1", "m1", "쉬는 중"), ev("e2", "m1", "없는 말"), ev("e3", "m3", "좋아!")],
        ),
      ]),
    );
    expect(r.content?.checks).toEqual({
      relinked: 0,
      requoted: 0,
      unquoted: 1,
      dropped_by: { banned: 1, placeholder: 1, empty: 1, evidence_unmatched: 1, evidence_orphan: 1 },
    });
  });

  // v2.5: 판정(실세·범인)도 속마음·호감 단정도 진단명도 남고, 속성 비하·성적 지향 단정·폭력 부추김만 지운다(표 테스트는 policy.test)
  it("판정 문장·호감 단정·진단명 붙이기는 남고, 속성 비하·성적 지향 단정·폭력 부추김은 지운다", () => {
    const keep = [
      "이 방의 실세는 철수다.",
      "약속 증발 사건의 범인은 민지다.",
      "새벽 수다의 주범이 철수임이 틀림없다.",
      "민지가 이 방의 연결 반장인 것 같다.",
      "철수가 범인일 확률이 매우 높다.",
      "철수는 민지를 놀리는 걸 좋아한다.",
      "민지는 사실 철수를 좋아한다.",
      "철수는 민지한테 반했다.",
      "철수는 민지에게 은근히 관심이 있다.",
      "철수는 ADHD다.",
    ];
    const drop = ["민지는 여자라서 약속을 못 지킨다.", "철수는 게이다.", "철수를 한 대 때려 줘야 한다."];
    const grounded = para("p0", "저녁마다 쉬는 이야기가 나왔다", ["e1"]);
    const r = run(report([sec("판정", [grounded, ...[...keep, ...drop].map((t, i) => para(`p${i + 1}`, t))], [ev("e1", "m1", "쉬는 중")])]));
    expect(r.content?.sections[0].paragraphs.map((p) => p.text).slice(1)).toEqual(keep);
    expect(r.dropped.checks.dropped_by).toEqual({ banned: drop.length });
    // 제목·헤드라인도 같은 검사
    const head = run(report([sec("민지는 철수를 좋아한다", [para("p1", "저녁 대화가 이어졌다")])], { headline: "이 방의 실세는 철수다", dek: "철수는 레즈비언이다" }));
    expect(head.content?.sections[0].title).toBe("민지는 철수를 좋아한다");
    expect(head.content?.dek).toBe("");
    expect(head.content?.headline).toBe("이 방의 실세는 철수다");
  });

  // v2.5(실측 3: inline_quote 7개로 문단이 지워졌다): 띄어쓰기·문장부호·ㅋ 개수·두 메시지 합침·글자 겹침 80%는 같은 말로 본다
  it("v2.5: 원문과 조금 다른 따옴표 대사는 정규화해서 맞으면 그대로 남는다", () => {
    const texts = [
      // 띄어쓰기·문장부호·ㅋ 개수
      "민지는 \"집에서 쉬는중 ㅋㅋㅋㅋ\"이라고 답했다.",
      "민지는 \"집에서 쉬는 중...!\"이라고 답했다.",
      // 연속한 두 메시지를 합쳤다(철수 m2 "영화 볼래?\n내일 저녁"은 한 메시지, m0 "오늘 뭐해?"와 m2를 합침)
      "철수는 \"오늘 뭐해? 영화 볼래?\"라고 물었다.",
    ];
    const r = run(report([sec("민지", texts.map((t, i) => para(`p${i + 1}`, t, ["e1"])), [ev("e1", "m1", "쉬는 중")], "민지")]));
    expect(r.content?.sections[0].paragraphs.map((p) => p.text)).toEqual(texts);
    expect(r.content?.checks).toMatchObject({ unquoted: 0, dropped_by: {} });
    expect(r.status).toBe("done");
  });

  it("v4.0.2: 본문에 옮겨 쓴 줄바꿈 표시(⏎)는 빈칸으로 바꾼다", () => {
    const r = run(report([sec("민지", [para("p1", "철수는 “영화 볼래? ⏎ 내일 저녁”이라고 물었다.", ["e1"])], [ev("e1", "m1", "쉬는 중")], "민지")]));
    expect(r.content?.sections[0].paragraphs[0].text).toBe("철수는 “영화 볼래? 내일 저녁”이라고 물었다.");
    expect(r.content?.checks).toMatchObject({ unquoted: 0 });
  });

  it("v4.0.2: 한두 글자 고쳐 쓴 따옴표 대사는 따옴표를 두고 그 메시지의 실제 글자로 바꾼다", () => {
    const r = run(
      report([
        sec("민지", [para("p1", "철수는 “영화 볼래? 내일 저역”이라고 물었다. 민지는 “집에서 쉬는 줌”이라고 했다.", ["e1"])], [ev("e1", "m1", "쉬는 중")], "민지"),
      ]),
    );
    const text = r.content?.sections[0].paragraphs[0].text ?? "";
    const said = [...text.matchAll(/“([^”]+)”/g)].map((m) => m[1]);
    // 짧은 말(정규화 8자 미만)은 한 글자만 달라도 다른 말이라 바꾸지 않고 따옴표를 뗀다
    expect(said).toEqual(["영화 볼래? 내일 저녁"]);
    expect(text).toContain("민지는 집에서 쉬는 줌이라고 했다.");
    expect(r.content?.checks).toMatchObject({ unquoted: 1, quote_snapped: 1 });
  });

  it("리뷰 I1: 뜻을 뒤집은 따옴표 대사(부정어를 더함·글자 순서를 바꿈)는 비슷해도 따옴표를 뗀다", () => {
    const texts = [
      "민지는 \"집에서 안 쉬는 중 ㅋㅋ\"이라고 답했다.",
      "철수는 \"내일 저녁 영화 볼래?\"라고 물었다.",
      "철수는 \"영화 안 볼래? 내일 저녁\"이라고 물었다.",
    ];
    const r = run(report([sec("민지", texts.map((t, i) => para(`p${i + 1}`, t, ["e1"])), [ev("e1", "m1", "쉬는 중")], "민지")]));
    expect(r.content?.sections[0].paragraphs.map((p) => p.text)).toEqual([
      "민지는 집에서 안 쉬는 중 ㅋㅋ이라고 답했다.",
      "철수는 내일 저녁 영화 볼래?라고 물었다.",
      "철수는 영화 안 볼래? 내일 저녁이라고 물었다.",
    ]);
    expect(r.content?.checks).toMatchObject({ unquoted: 3, dropped_by: {} });
  });

  it("v2.5: 따옴표 대사가 많이 틀려도 문단이 지워지지 않아 partial이 되지 않는다", () => {
    const paragraphs = Array.from({ length: 10 }, (_, i) => para(`p${i + 1}`, `민지는 \"지어낸 말 ${i}번\"이라고 했다.`));
    const r = run(report([sec("민지", paragraphs, [], "민지")]));
    expect(r.status).toBe("done");
    expect(r.content?.sections[0].paragraphs.map((p) => p.text)).toEqual(Array.from({ length: 10 }, (_, i) => `민지는 지어낸 말 ${i}번이라고 했다.`));
    expect(r.content?.checks).toMatchObject({ unquoted: 10, dropped_by: {} });
  });

  it("v2.5 근거: m번호 메시지와 정규화로 맞으면 그 메시지의 원문 글자로 바꿔 넣는다(requoted)", () => {
    const r = run(
      report([
        sec(
          "근거",
          [para("p1", "저녁마다 쉬었다", ["e1", "e2", "e3"])],
          // e1: 띄어쓰기만 다름 → 원문 "쉬는 중". e2: ㅋ 개수 → 원문의 ㅋ 반복까지. e3: 줄바꿈·문장부호 없이
          [ev("e1", "m1", "쉬는중"), ev("e2", "m1", "쉬는 중ㅋㅋㅋㅋ"), ev("e3", "m2", "볼래 내일 저녁")],
        ),
      ]),
    );
    expect(r.content?.sections[0].evidence.map((e) => [e.msg_id, e.quote, e.sender])).toEqual([
      ["m1", "쉬는 중", "민지"],
      ["m1", "쉬는 중 ㅋㅋ", "민지"],
      ["m2", "볼래?\n내일 저녁", "철수"],
    ]);
    expect(r.content?.checks).toMatchObject({ requoted: 3, relinked: 0, dropped_by: {} });
  });

  it("v2.5 근거: 정규화로 relink하고, 그래도 없으면 m번호 메시지와 글자 겹침 80% 이상일 때 그 메시지 전체를 넣는다", () => {
    const r = run(
      report([
        sec(
          "민지",
          [para("p1", "민지는 저녁마다 쉬었다", ["e1", "e2", "e3"])],
          [
            // e1: m0(철수 "오늘 뭐해?")에는 없고 가까운 m1(민지)에 정규화로 있다
            ev("e1", "m0", "집에서쉬는중"),
            // e2: m3 "좋아!"와 한 글자 다름(겹침 2/2가 아니다) → 못 찾는다
            ev("e2", "m3", "싫어!"),
            // e3: m5(민지 "집에서 쉬는 중 ㅋㅋ")와 글자 겹침 80% 이상 → 메시지 전체
            ev("e3", "m5", "집에서 쉬는 중 ㅎㅎ"),
          ],
          "민지",
        ),
      ]),
    );
    expect(r.content?.sections[0].evidence.map((e) => [e.id, e.msg_id, e.quote, e.sender])).toEqual([
      ["e1", "m1", "집에서 쉬는 중", "민지"],
      ["e3", "m5", "집에서 쉬는 중 ㅋㅋ", "민지"],
    ]);
    expect(r.content?.checks).toMatchObject({ relinked: 1, requoted: 2, dropped_by: { evidence_unmatched: 1 } });
    // 문단은 남고 못 찾은 근거 id만 빠진다
    expect(r.content?.sections[0].paragraphs[0].evidence_ids).toEqual(["e1", "e3"]);
  });

  // 리뷰 minor 3: 검증은 270초 마감 뒤에 돌고 maxDuration까지 30초뿐이다. 이름 없는 따옴표는 모든 메시지와 대 보므로 큰 대화에서도 빨라야 한다
  it("큰 가짜 대화(메시지 약 5만 개·60만 자)에서 지어낸 따옴표 320개가 든 리포트도 1초 안에 검증한다", () => {
    const names = ["민지", "철수", "영희", "지훈", "수아"];
    const syll = "가나다라마바사아자차카타파하오늘내일영화보러갈래진짜너무좋아싫어회사집밥먹자언제어디왜ㅋㅋㅎㅎ";
    let seed = 7;
    const rnd = (k: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % k;
    };
    const word = () => Array.from({ length: 1 + rnd(4) }, () => syll[rnd(syll.length)]).join("");
    const messages: ChatMessage[] = [];
    for (let chars = 0, id = 0; chars < 600_000; id++) {
      const text = Array.from({ length: 2 + rnd(10) }, word).join(" ");
      chars += text.length;
      messages.push({ id, ts: Date.UTC(2026, 0, 1) + id * 60_000, sender: names[rnd(names.length)], kind: "text", text, line: id + 1 });
    }
    const p = buildPayload({ messages, tone: "fact", concept: "group", kind: "group", tokenBudget: 2_000_000, tokensPerChar: 1 });
    const big = payloadIndex(p);
    expect(big.size).toBeGreaterThan(50_000);
    const fake = () => `"${word()}${word()} ${word()} ${word()}"`;
    const sections = Array.from({ length: 16 }, (_, s) =>
      sec(
        `섹션 ${s}`,
        Array.from({ length: 5 }, (_, k) => para(`p${k + 1}`, `누군가 ${fake()} 하고 말했다. 그리고 또 ${fake()} 하고 이어졌다. `.repeat(2))),
        [],
        "group",
      ),
    );
    const t0 = performance.now();
    const r = validateReport(report(sections), big, p.stats, { truncated: false, tone: "fact", members: p.members });
    const ms = performance.now() - t0;
    expect(r.status).toBe("done");
    expect(r.content?.checks?.unquoted).toBeGreaterThan(100);
    expect(ms, `검증 ${Math.round(ms)}ms`).toBeLessThan(1_000);
  });

  // v2.7: 같은 분에 연달아 보낸 메시지는 한 줄(m<첫 id>+<k>)로 묶여 간다. 모델이 줄 머리 번호를 들어도 말풍선은 실제 메시지 하나다
  describe("v2.7 묶음 줄", () => {
    const bundled = () => {
      const rows: [string, number, string][] = [
        ["철수", kst(1, 20, 0), "오늘 영화 볼래?"],
        ["민지", kst(1, 20, 5), "집에서 쉬는 중"],
        ["민지", kst(1, 20, 5), "넷플릭스 보는 중이야"],
        ["민지", kst(1, 20, 5), "같이 볼래?"],
        ["철수", kst(1, 20, 6), "영화 볼래?\n내일 저녁"],
        ["철수", kst(1, 20, 6), "ㅋㅋ"],
        ["민지", kst(1, 20, 10), "좋아!"],
      ];
      const messages: ChatMessage[] = rows.map(([sender, ts, text], id) => ({ id, ts, sender, kind: "text", text, line: id + 1 }));
      const build = (tokenBudget: number) => buildPayload({ messages, tone: "fact", concept: "couple", kind: "pair", tokenBudget, tokensPerChar: 1 });
      const p = build(build(1_000_000).transcript.length);
      return { p, idx: payloadIndex(p) };
    };
    const { p, idx: bIdx } = bundled();
    const runB = (raw: unknown) => validateReport(raw, bIdx, p.stats, { truncated: false, tone: "fact", members: p.members });
    const one = (msg_id: string, quote: string, about = "group") =>
      runB(report([sec("근거", [para("p1", "저녁 대화가 이어졌다", ["e1"])], [ev("e1", msg_id, quote)], about)]));

    it("전제: 민지의 세 메시지가 m1+2 한 줄, 철수의 글·반응이 m4+1 한 줄로 갔다", () => {
      expect(p.transcript.split("\n").map((l) => l.split("|")[0])).toEqual(["# 2026-10-01", "m0", "m1+2", "m4+1", "m6"]);
    });

    it("줄 머리 번호(m1)를 들어도 quote가 든 같은 줄의 메시지(m3)로 잇고, 보낸 사람·시각은 그 메시지의 것이다(relink로 세지 않는다)", () => {
      const r = one("m1", "같이 볼래?");
      expect(r.content?.sections[0].evidence).toEqual([{ id: "e1", msg_id: "m3", quote: "같이 볼래?", sender: "민지", at: "2026-10-01T20:05:00+09:00" }]);
      expect(r.content?.checks).toMatchObject({ relinked: 0, requoted: 0, dropped_by: {} });
    });

    it("머리를 그대로 옮긴 m1+2도 m1로 읽는다", () => {
      expect(one("m1+2", "넷플릭스 보는 중").content?.sections[0].evidence.map((e) => [e.msg_id, e.quote])).toEqual([["m2", "넷플릭스 보는 중"]]);
    });

    it("같은 줄 메시지를 먼저 본다: 짧은 quote가 번호가 더 가까운 다른 사람 메시지(m0)에도 있어도 같은 줄의 m3", () => {
      expect(one("m1", "볼래?").content?.sections[0].evidence.map((e) => [e.msg_id, e.sender])).toEqual([["m3", "민지"]]);
    });

    it("같은 줄 메시지와 정규화로 맞으면 그 메시지의 원문 글자로 바꿔 넣는다(requoted)", () => {
      const r = one("m1", "넷플릭스보는중이야");
      expect(r.content?.sections[0].evidence.map((e) => [e.msg_id, e.quote])).toEqual([["m2", "넷플릭스 보는 중이야"]]);
      expect(r.content?.checks).toMatchObject({ relinked: 0, requoted: 1 });
    });

    it("두 메시지에 걸친 근거는 이어 붙인 글로 보이지 않는다: 같은 줄 메시지 하나와 80% 넘게 겹치면 그 메시지 전체, 아니면 뺀다(문단은 남는다)", () => {
      const close = one("m1", "쉬는 중 넷플릭스");
      expect(close.content?.sections[0].evidence.map((e) => [e.msg_id, e.quote])).toEqual([["m2", "넷플릭스 보는 중이야"]]);
      const r = one("m1", "중 같이");
      expect(r.content?.sections[0].evidence).toEqual([]);
      expect(r.content?.sections[0].paragraphs[0].evidence_ids).toEqual([]);
      expect(r.content?.checks).toMatchObject({ dropped_by: { evidence_unmatched: 1 } });
    });

    it("문단 안 따옴표 대사는 묶음의 메시지들(연속 두세 개 이어 붙인 것 포함)과 대 본다", () => {
      const r = runB(
        report([
          sec("민지", [para("p1", '민지는 "집에서 쉬는 중 넷플릭스 보는 중이야"라고 했다. 그리고 "같이 볼래?" 하고 물었다. 철수는 "영화 볼래"라고 했다')], [], "민지"),
        ]),
      );
      expect(r.content?.sections[0].paragraphs[0].text).toContain('"집에서 쉬는 중 넷플릭스 보는 중이야"');
      expect(r.content?.checks).toMatchObject({ unquoted: 0 });
    });

    it("v3.6: 모델이 글에 옮겨 쓴 묶음 경계(¦)는 빈칸 하나로 바꾸고, 그 인용은 그대로 원문과 맞는다", () => {
      const r = runB(
        report(
          [
            sec(
              "민지 ¦ 저녁",
              [para("p1", '민지가 "집에서 쉬는 중 ¦ 넷플릭스 보는 중이야"라고 했다. 이어서 "같이 볼래?¦좋아!" 하고 끝났다', [])],
              [],
              "민지",
            ),
          ],
          { headline: "쉬는 중 ¦ 넷플릭스", reading_notes: [{ range: "10-01~10-01", note: "영화 ¦ 넷플릭스" }] },
        ),
      );
      const text = r.content?.sections[0].paragraphs[0].text;
      expect(text).toBe('민지가 "집에서 쉬는 중 넷플릭스 보는 중이야"라고 했다. 이어서 "같이 볼래? 좋아!" 하고 끝났다');
      expect(r.content?.sections[0].title).toBe("민지 저녁");
      expect(r.content?.headline).toBe("쉬는 중 넷플릭스");
      expect(r.content?.reading_notes[0].note).toBe("영화 넷플릭스");
      expect(JSON.stringify(r.content)).not.toContain("¦");
      // 두 인용 모두 민지가 연달아 보낸 메시지(m1·m2, m3·m6)라 원문과 맞는다(빈칸 없이 붙은 ¦도 지운다)
      expect(r.content?.checks).toMatchObject({ unquoted: 0 });
    });
  });

  // v2.8: 인트로 호출이 매기는 케미 온도(chemistry). 범위·형식만 보고, 틀린 항목만 버린다
  describe("v2.8 케미 온도", () => {
    const base = (over: Record<string, unknown> = {}, sections: Section[] = [sec("저녁", [para("p1", "저녁마다 이야기가 이어졌다")])]) =>
      run(report(sections, over as Partial<Report>));

    it("0~100 정수 점수와 한 줄은 그대로 저장한다(한 줄의 {{stat:…}}·판정·점수 말도 된다)", () => {
      const r = base({ chemistry: { score: 78, line: "케미 온도 78도, 탐정의 감으로는 이미 한 팀이다" } });
      expect(r.status).toBe("done");
      expect(r.content?.chemistry).toEqual({ score: 78, line: "케미 온도 78도, 탐정의 감으로는 이미 한 팀이다" });
      expect(base({ chemistry: { score: 0, line: "" } }).content?.chemistry).toEqual({ score: 0, line: "" });
      expect(base({ chemistry: { score: 100, line: "{{stat:total}}개 내내 붙어 다녔다" } }).content?.chemistry?.line).toBe("{{stat:total}}개 내내 붙어 다녔다");
    });

    it("점수가 범위 밖·소수·숫자가 아니거나 모양이 틀리면 케미 온도만 버리고(chemistry_invalid) 리포트는 그대로다", () => {
      for (const chemistry of [{ score: 101, line: "x" }, { score: -1, line: "x" }, { score: 78.5, line: "x" }, { score: "78", line: "x" }, { line: "x" }, "78", 78]) {
        const r = base({ chemistry });
        expect(r.status, JSON.stringify(chemistry)).toBe("done");
        expect(r.content).not.toHaveProperty("chemistry");
        expect(r.content?.checks?.dropped_by).toEqual({ chemistry_invalid: 1 });
      }
    });

    it("null이거나 없으면(맡지 않은 응답·예전 출력) 케미 온도 없이 저장하고 세지 않는다", () => {
      for (const over of [{ chemistry: null }, { chemistry: undefined }]) {
        const r = base(over);
        expect(r.status).toBe("done");
        expect(r.content).not.toHaveProperty("chemistry");
        expect(r.content?.checks?.dropped_by).toEqual({});
      }
    });

    it("한 줄이 80자를 넘거나 금지 표현·개인정보·풀리지 않는 자리표시자가 들면 한 줄만 비운다. 원문에 없는 따옴표는 뗀다", () => {
      const line = (text: string) => base({ chemistry: { score: 64, line: text } }).content?.chemistry;
      expect(line("가".repeat(81))).toEqual({ score: 64, line: "" });
      expect(line("가".repeat(80))).toEqual({ score: 64, line: "가".repeat(80) });
      expect(line("철수는 게이다")).toEqual({ score: 64, line: "" });
      expect(line("케미 64%")).toEqual({ score: 64, line: "" });
      expect(line("연락은 010-1234-5678로")).toEqual({ score: 64, line: "" });
      expect(line("{{stat:nope}} 만큼 붙어 있다")).toEqual({ score: 64, line: "" });
      expect(line('민지는 "사랑해"라고 했다')).toEqual({ score: 64, line: "민지는 사랑해라고 했다" });
    });

    it("예전 모양 출력(chemistry 필드 없음)도 그대로 done이다", () => {
      const old = {
        safety: { flag: "none" },
        declined_topics: [],
        reading_notes: [],
        headline: "h",
        dek: "d",
        sections: [{ part: "nag_cards", icon: "🙄", title: "철수", about: "철수", paragraphs: [{ key: "p1", text: "철수는 저녁마다 짧게 답했다", evidence_ids: [] }], evidence: [] }],
      };
      const r = run(old);
      expect(r.status).toBe("done");
      expect(r.content).not.toHaveProperty("chemistry");
      expect(Object.keys(r.content!.sections[0]).sort()).toEqual(["about", "evidence", "icon", "paragraphs", "part", "title"]);
    });

    it("v3.0: 예전 출력이 섹션에 끼워 보낸 성격 유형 추측 필드는 저장하지 않는다(done, 다른 칸·집계는 그대로)", () => {
      const legacy = { ...sec("철수", [para("p1", "철수는 저녁마다 짧게 답했다")], [], "철수", "nag_cards"), mbti: "ENFP", mbti_reason: "즉흥형" };
      const r = run(report([legacy]));
      expect(r.status).toBe("done");
      expect(Object.keys(r.content!.sections[0]).sort()).toEqual(["about", "evidence", "icon", "paragraphs", "part", "title"]);
      expect(r.content?.checks?.dropped_by).toEqual({});
    });
  });

  // v2.9: 개인별 호출이 사람 섹션마다 페르소나를, 마무리 호출이 관계 카드를 쓴다. 글은 제목처럼 검사하고, 명대사는 근거처럼 원문과 대 본다
  describe("v2.9 페르소나·관계 카드", () => {
    type Persona = NonNullable<Section["persona"]>;
    const full = (over: Partial<Persona> = {}): Persona => ({
      title: "",
      intro: "질문으로 하루를 여는 사람",
      traits: { communication: "짧게 묻고 길게 기다린다.", emotion: "좋으면 바로 말한다.", humor: "영화 대사로 웃긴다.", energy: "저녁 8시에 켜진다." },
      interests: ["영화", "저녁 메뉴", "주말"],
      values: ["#약속은지킨다", "솔직함", " #저녁형 인간 "],
      quotes: [
        { msg_id: "m0", quote: "오늘 뭐해?" },
        { msg_id: "m2", quote: "영화 볼래?" },
      ],
      hidden: "사실 영화보다 같이 보는 사람이 좋다.",
      tip: "저녁 8시 전에 말을 걸면 답이 빠르다.",
      ...over,
    });
    const chulsoo = (persona: unknown) => ({ ...sec("철수 카드", [para("p1", "철수는 저녁마다 묻는다")], [], "철수", "nag_cards"), persona }) as Section;
    const stored = (persona: unknown) => run(report([chulsoo(persona)])).content!.sections[0];

    it("사람 섹션의 페르소나를 저장한다: 명대사는 그 사람의 메시지로 확인해 번호·시각을 채우고, 해시태그는 #·띄어쓰기를 뗀다", () => {
      const r = run(report([chulsoo(full())]));
      expect(r.status).toBe("done");
      expect(r.content?.sections[0].persona).toEqual({
        intro: "질문으로 하루를 여는 사람",
        traits: { communication: "짧게 묻고 길게 기다린다.", emotion: "좋으면 바로 말한다.", humor: "영화 대사로 웃긴다.", energy: "저녁 8시에 켜진다." },
        interests: ["영화", "저녁 메뉴", "주말"],
        values: ["약속은지킨다", "솔직함", "저녁형인간"],
        quotes: [
          { msg_id: "m0", quote: "오늘 뭐해?", sender: "철수", at: "2026-10-01T20:00:00+09:00" },
          { msg_id: "m2", quote: "영화 볼래?", sender: "철수", at: "2026-10-01T20:06:00+09:00" },
        ],
        hidden: "사실 영화보다 같이 보는 사람이 좋다.",
        tip: "저녁 8시 전에 말을 걸면 답이 빠르다.",
      });
      expect(r.content?.checks?.dropped_by).toEqual({});
    });

    it("명대사: 원문에 없거나 다른 사람의 말이면 빼고(persona_quote_unmatched), 번호가 틀려도 그 사람의 말이면 다시 잇는다. 많아야 5개, 같은 메시지는 한 번", () => {
      const quotes = [
        { msg_id: "m1", quote: "쉬는 중" }, // 민지의 말
        { msg_id: "m0", quote: "지어낸 대사" },
        { msg_id: "m9", quote: "오늘 뭐해?" }, // 번호가 틀림 → 가까운 철수 메시지(m8)
        { msg_id: "m8", quote: "오늘 뭐해?" }, // 위와 같은 메시지
        { msg_id: "m4", quote: "오늘 뭐해?" },
        { msg_id: "m0", quote: "오늘 뭐해?" },
        { msg_id: "m2", quote: "영화 볼래?" },
        { msg_id: "m6", quote: "영화 볼래?" },
        { msg_id: "m10", quote: "영화 볼래?" },
      ];
      const r = run(report([chulsoo(full({ quotes }))]));
      const kept = r.content!.sections[0].persona!.quotes;
      expect(kept.map((q) => [q.msg_id, q.sender])).toEqual([
        ["m8", "철수"],
        ["m4", "철수"],
        ["m0", "철수"],
        ["m2", "철수"],
        ["m6", "철수"],
      ]);
      expect(r.content?.checks?.dropped_by).toEqual({ persona_quote_unmatched: 2 });
    });

    it("report-28 명대사가 3개가 안 되면 그 섹션 근거 중 그 사람의 말로 3개까지 채운다(persona_filled). 다른 사람의 말·같은 메시지는 빼고, 3개면 채우지 않는다", () => {
      const evidence = [ev("e1", "m0", "오늘 뭐해?"), ev("e2", "m1", "집에서 쉬는 중"), ev("e3", "m2", "영화 볼래?"), ev("e4", "m4", "오늘 뭐해?"), ev("e5", "m8", "오늘 뭐해?")];
      const card = (persona: unknown) =>
        ({ ...sec("철수 카드", [para("p1", "철수는 저녁마다 묻는다", ["e1", "e2", "e3", "e4", "e5"])], evidence, "철수", "nag_cards"), persona }) as Section;
      // 모델 명대사: 맞는 것 하나(m2) + 지어낸 말 하나 → 근거에서 철수의 말을 차례로(m0, m2는 이미 있어 건너뛰고 m4) 채운다. 민지의 말(m1)은 안 쓴다
      const short = run(report([card(full({ quotes: [{ msg_id: "m2", quote: "영화 볼래?" }, { msg_id: "m9", quote: "지어낸 말" }] }))]));
      expect(short.content!.sections[0].persona!.quotes.map((q) => [q.msg_id, q.sender])).toEqual([
        ["m2", "철수"],
        ["m0", "철수"],
        ["m4", "철수"],
      ]);
      expect(short.content?.checks?.persona_filled).toBe(2);
      expect(short.content?.checks?.dropped_by).toEqual({ persona_quote_unmatched: 1 });
      // 명대사가 이미 3개면 채우지 않는다
      const enough = run(report([card(full({ quotes: [{ msg_id: "m0", quote: "오늘 뭐해?" }, { msg_id: "m2", quote: "영화 볼래?" }, { msg_id: "m6", quote: "영화 볼래?" }] }))]));
      expect(enough.content!.sections[0].persona!.quotes.map((q) => q.msg_id)).toEqual(["m0", "m2", "m6"]);
      expect(enough.content?.checks?.persona_filled).toBeUndefined();
    });

    it("v3.8.1 근거로도 3개가 안 되면 그 섹션 본문에 따옴표로 남은 인용 중 그 사람이 보낸 말로 채운다. 다른 사람의 말·네 글자 미만·이미 있는 말은 빼고 긴 말부터", () => {
      // 본문 인용: 철수의 말 둘(m0·m2), 민지의 말(빼야 한다), 짧은 말(뭐해, 빼야 한다). 근거·모델 명대사는 없다
      const body = [
        para("p1", '철수는 저녁마다 "오늘 뭐해?"로 연다. 민지가 "집에서 쉬는 중"이라고 하면 철수는 "영화 볼래?" 하고 받는다.'),
        para("p2", '철수는 "뭐해"도 자주 쓴다.'),
      ];
      const r = run(report([{ ...sec("철수 카드", body, [], "철수", "nag_cards"), persona: full({ quotes: [] }) } as Section]));
      expect(r.content!.sections[0].paragraphs.map((p) => p.text)).toEqual(body.map((p) => p.text));
      expect(r.content!.sections[0].persona!.quotes).toEqual([
        { msg_id: "m0", quote: "오늘 뭐해?", sender: "철수", at: "2026-10-01T20:00:00+09:00" },
        { msg_id: "m2", quote: "영화 볼래?", sender: "철수", at: "2026-10-01T20:06:00+09:00" },
      ]);
      expect(r.content?.checks?.persona_filled).toBe(2);

      // 근거로 하나(m0) 채운 뒤 본문에서 긴 말부터 3개까지: 주말에 등산 가자(m2) → 오늘 뭐해(이미 있다)·등산 가자(이미 있는 말 안에 든다) 건너뜀
      // → 영화 볼래(m4). 배고파는 네 글자가 안 되고, 출근 싫어는 3개가 차서 못 들어간다
      const lines: [string, string][] = [
        ["철수", "오늘 뭐해?"],
        ["민지", "집에서 쉬는 중"],
        ["철수", "주말에 등산 가자"],
        ["철수", "배고파 죽겠다"],
        ["철수", "영화 볼래?"],
        ["철수", "출근 싫어"],
        ["민지", "좋아!"],
      ];
      const messages: ChatMessage[] = lines.map(([sender, text], id) => ({ id, ts: kst(1, 20, id), sender, kind: "text", text, line: id + 1 }));
      const p = buildPayload({ messages, tone: "fact", concept: "couple", kind: "pair", tokenBudget: 1_000_000, tokensPerChar: 1 });
      const card = {
        ...sec(
          "철수 카드",
          [
            para("p1", '철수는 "오늘 뭐해?"로 연다. "등산 가자"를 입에 달고 "주말에 등산 가자"도 던진다.', ["e1"]),
            para("p2", '"영화 볼래?" 하고 묻고 "배고파"를 붙인다. "출근 싫어"도 한다. "오늘 뭐해"는 또 나온다.'),
          ],
          [ev("e1", "m0", "오늘 뭐해?")],
          "철수",
          "nag_cards",
        ),
        persona: full({ quotes: [] }),
      } as Section;
      const filled = validateReport(report([card]), payloadIndex(p), p.stats, { truncated: false, tone: "fact", members: p.members });
      expect(filled.content!.sections[0].paragraphs.map((x) => x.text)).toEqual(card.paragraphs.map((x) => x.text));
      expect(filled.content!.sections[0].persona!.quotes.map((q) => [q.msg_id, q.quote, q.sender])).toEqual([
        ["m0", "오늘 뭐해?", "철수"],
        ["m2", "주말에 등산 가자", "철수"],
        ["m4", "영화 볼래?", "철수"],
      ]);
      expect(filled.content?.checks?.persona_filled).toBe(3);
    });

    it("report-30 '제일 먼저'·'가장 먼저'는 '먼저'로 줄인다(헤드라인·dek·제목·문단·페르소나·케미 한 줄). 따옴표 안 원문·별명은 그대로, 다른 최상급은 두고 고친 수는 first_trimmed", () => {
      const lines: [string, string][] = [
        ["철수", "내가 제일 먼저 왔다"],
        ["민지", "오늘은 늦었어"],
      ];
      const messages: ChatMessage[] = lines.map(([sender, text], id) => ({ id, ts: kst(1, 20, id), sender, kind: "text", text, line: id + 1 }));
      const p = buildPayload({ messages, tone: "fact", concept: "couple", kind: "pair", tokenBudget: 1_000_000, tokensPerChar: 1 });
      const card = {
        ...sec(
          "철수는 제일 먼저 온다",
          [para("p1", "철수는 늘 제일 먼저 온다. \"내가 제일 먼저 왔다\" 하고 자랑한다. 민지는 가장먼저 사과한다. '제일 먼저 상'은 철수 몫이다. 철수가 제일 웃기다.")],
          [],
          "철수",
          "nag_cards",
        ),
        persona: full({ quotes: [], hidden: "사과도 제일 먼저 한다." }),
      } as Section;
      const raw = report([card], { headline: "제일 먼저 오는 철수", dek: "가장 먼저 답하는 쪽은 민지다", chemistry: { score: 70, line: "제일 먼저 웃는 쪽이 이긴다" } });
      const r = validateReport(raw, payloadIndex(p), p.stats, { truncated: false, tone: "fact", members: p.members });
      const c = r.content!;
      expect(c.headline).toBe("먼저 오는 철수");
      expect(c.dek).toBe("먼저 답하는 쪽은 민지다");
      expect(c.chemistry?.line).toBe("먼저 웃는 쪽이 이긴다");
      expect(c.sections[0].title).toBe("철수는 먼저 온다");
      expect(c.sections[0].paragraphs[0].text).toBe("철수는 늘 먼저 온다. \"내가 제일 먼저 왔다\" 하고 자랑한다. 민지는 먼저 사과한다. '제일 먼저 상'은 철수 몫이다. 철수가 제일 웃기다.");
      expect(c.sections[0].persona!.hidden).toBe("사과도 먼저 한다.");
      expect(c.checks?.first_trimmed).toBe(7);
      expect(c.checks?.unquoted).toBe(0);
    });

    it("v3.7.1 명대사: 정규화해 두 글자가 안 되는 말(야·응 같은 한 글자 대답)은 빼고 persona_quote_short로 센다", () => {
      const quotes = [
        { msg_id: "m0", quote: "뭐" }, // 철수의 말 '오늘 뭐해?'의 한 글자
        { msg_id: "m4", quote: "오늘" },
        { msg_id: "m2", quote: "영화 볼래?" },
      ];
      const r = run(report([chulsoo(full({ quotes }))]));
      expect(r.content!.sections[0].persona!.quotes.map((q) => q.msg_id)).toEqual(["m4", "m2"]);
      expect(r.content?.checks?.dropped_by).toEqual({ persona_quote_short: 1 });
    });

    it("글이 길거나 금지 표현·개인정보가 든 칸만 비우고, 목록은 비운 칸을 빼고 관심사·해시태그 5개까지(20자 이하)", () => {
      const p = stored(
        full({
          intro: "가".repeat(81),
          hidden: "철수는 게이다",
          tip: "연락은 010-1234-5678",
          traits: { communication: "가".repeat(151), emotion: "좋으면 바로 말한다.", humor: "", energy: "저녁형" },
          interests: ["영화", "", "가".repeat(21), "주말", "야식", "산책", "게임", "음악"],
          values: ["#", "#하나", "둘", "셋", "넷", "다섯", "여섯"],
        }),
      ).persona!;
      expect([p.intro, p.hidden, p.tip]).toEqual(["", "", ""]);
      expect(p.traits).toEqual({ communication: "", emotion: "좋으면 바로 말한다.", humor: "", energy: "저녁형" });
      expect(p.interests).toEqual(["영화", "주말", "야식", "산책", "게임"]);
      expect(p.values).toEqual(["하나", "둘", "셋", "넷", "다섯"]);
    });

    it("사람이 아닌 섹션·null·모양이 틀린 것·남은 것이 없는 페르소나는 저장하지 않는다(리포트는 그대로)", () => {
      const group = run(report([{ ...sec("둘", [para("p1", "저녁마다 이야기했다")]), persona: full() } as Section]));
      expect(group.content?.sections[0]).not.toHaveProperty("persona");
      for (const bad of [null, undefined, "페르소나", { intro: 3 }, full({ intro: "", hidden: "", tip: "", interests: [], values: [], quotes: [], traits: { communication: "", emotion: "", humor: "", energy: "" } })]) {
        const r = run(report([chulsoo(bad)]));
        expect(r.status, JSON.stringify(bad)).toBe("done");
        expect(r.content?.sections[0]).not.toHaveProperty("persona");
      }
    });

    it("v3.3 별명 칩(title): 2~14자이고 검사를 통과한 것만 저장한다. 앞의 🏆·감싼 따옴표는 떼고, 틀리면 그 칸만 버린다", () => {
      expect(PERSONA_TITLE_MIN).toBe(2);
      const title = (t: string) => stored(full({ title: t })).persona?.title;
      expect(title("질문 반장")).toBe("질문 반장");
      expect(title(" 🏆 소집 반장 ")).toBe("소집 반장");
      expect(title("'간보기 장인'")).toBe("간보기 장인");
      expect(title("가".repeat(14))).toBe("가".repeat(14));
      for (const bad of ["", "반", "가".repeat(15), "케미 99%", "철수는 게이다", "{{stat:total}}개 장인", "연락 010-1234-5678", "두 줄\n제목"]) {
        const p = stored(full({ title: bad })).persona;
        expect(p, bad).toBeDefined();
        expect(p, bad).not.toHaveProperty("title");
        // 다른 칸은 그대로
        expect(p?.intro).toBe("질문으로 하루를 여는 사람");
      }
      // 비밀번호는 가린다(v3.3 작업 1과 같은 규칙)
      expect(title("비번 1234 장인")).toBe("비번 [비번] 장인");
      // 예전 출력(title 없음)도 그대로 읽는다
      const { title: _, ...old } = full();
      expect(run(report([chulsoo(old)])).content?.sections[0].persona).not.toHaveProperty("title");
      // title만 남아도 페르소나를 저장한다
      const only = full({ title: "저녁 반장", intro: "", hidden: "", tip: "", interests: [], values: [], quotes: [], traits: { communication: "", emotion: "", humor: "", energy: "" } });
      expect(stored(only).persona?.title).toBe("저녁 반장");
    });

    it("관계 카드: 글을 검사해 저장하고 내부 농담은 3개까지. null·모양 오류·빈 카드는 저장하지 않는다", () => {
      const relationship = {
        one_line: "저녁 8시마다 출석하는 2인조",
        to_each_other: "철수에게 민지는 하루의 마침표, 민지에게 철수는 질문 담당이다.",
        inside_jokes: ["영화 볼래?", "", "쉬는 중", "넷째", "다섯째"],
        conflict: "영화를 고를 때 부딪히지만 결국 민지가 정한다.",
      };
      const r = run(report([sec("저녁", [para("p1", "저녁마다 이야기가 이어졌다")])], { relationship } as Partial<Report>));
      expect(r.content?.relationship).toEqual({ ...relationship, inside_jokes: ["영화 볼래?", "쉬는 중", "넷째"] });
      const banned = run(report([sec("저녁", [para("p1", "저녁마다 이야기가 이어졌다")])], { relationship: { ...relationship, one_line: "케미 92%" } } as Partial<Report>));
      expect(banned.content?.relationship?.one_line).toBe("");
      for (const bad of [null, "관계", { one_line: 1 }, { one_line: "", to_each_other: "", inside_jokes: [], conflict: "" }]) {
        const x = run(report([sec("저녁", [para("p1", "저녁마다 이야기가 이어졌다")])], { relationship: bad } as unknown as Partial<Report>));
        expect(x.status, JSON.stringify(bad)).toBe("done");
        expect(x.content).not.toHaveProperty("relationship");
      }
    });
  });

  describe("v3.3 서수 문단 정렬", () => {
    it("ordinalOf: 첫 번째·첫째·'잔소리 하나.'·1.·①로 시작하면 그 서수, 아니면 null", () => {
      const cases: [string, number | null][] = [
        ["첫 번째 증거물: 대화를 연 사람은", 1],
        ["두번째로 보이는 장면은", 2],
        ["  세 번째, 새벽 사진", 3],
        ["첫째, 답장이 늦다", 1],
        ["둘째로 약속을 미룬다", 2],
        ["잔소리 하나. 답장은 하는데", 1],
        ["잔소리 셋: 사진만 올린다", 3],
        ["하나. 날짜를 안 정한다", 1],
        ["\"넷째,\" 하고 말을 이었다", 4],
        ["1. 답장이 늦다", 1],
        ["② 사진만 보낸다", 2],
        ["첫째 날 아침에 방이 열렸다", null],
        ["이 둘, 매일 밤 떠든다", null],
        ["하나도 안 빼고 답한다", null],
        ["셋이 모이면 시끄럽다", null],
        ["2024년 봄에", null],
        // 리뷰 M3: 숫자 바로 뒤 ',숫자'는 서수가 아니다
        ["12,000원짜리 야식을 시킨다", null],
        ["1,2번 방이 시끄럽다", null],
        ["3, 2, 1 카운트다운을 센다", 3],
        ["", null],
      ];
      for (const [text, n] of cases) expect(ordinalOf(text), text).toBe(n);
    });

    it("sortByOrdinal: 서수 문단만 서수 순서로 안정 정렬하고, 서수 없는 문단은 제자리다. 서수 문단이 하나뿐이면 그대로", () => {
      const p = (text: string) => ({ text });
      const t = (xs: { text: string }[]) => xs.map((x) => x.text);
      expect(t(sortByOrdinal([p("소개"), p("잔소리 둘. b"), p("잔소리 하나. a"), p("맺음")]))).toEqual(["소개", "잔소리 하나. a", "잔소리 둘. b", "맺음"]);
      expect(t(sortByOrdinal([p("셋째, c"), p("사이"), p("첫째, a"), p("둘째, b")]))).toEqual(["첫째, a", "사이", "둘째, b", "셋째, c"]);
      // 리뷰 M3: 서수가 1부터 겹침 없이 이어질 때만 정렬한다. 겹치거나 1에서 시작하지 않거나 건너뛰면(서술 문장일 수 있다) 그대로
      for (const xs of [
        ["둘째, x", "첫째, a", "둘째, y"],
        ["두 번째로 많은 말은 ㅋㅋ다", "결국 둘, 같이 웃는다"],
        ["셋째, c", "둘째, b"],
        ["셋째, c", "첫째, a"],
        ["3, 2, 1 카운트", "소개", "5. 마무리"],
      ]) {
        const input = xs.map(p);
        expect(sortByOrdinal(input), xs.join("|")).toBe(input);
      }
      const one = [p("둘째, b"), p("a")];
      expect(sortByOrdinal(one)).toBe(one);
    });

    it("검증이 섹션 문단을 서수 순서로 다시 놓고 p1, p2…를 다시 매긴다. 근거는 문단을 따라간다", () => {
      const r = run(
        report([
          sec(
            "철수 카드",
            [para("p1", "잔소리 둘. 철수는 영화 얘기만 한다", ["e2"]), para("p2", "잔소리 하나. 철수는 매일 묻는다", ["e1"]), para("p3", "그래도 저녁마다 온다")],
            [ev("e1", "m0", "오늘 뭐해?"), ev("e2", "m2", "영화 볼래?")],
            "철수",
            "nag_cards",
          ),
        ]),
      );
      const s0 = r.content!.sections[0];
      expect(s0.paragraphs).toEqual([
        { key: "p1", text: "잔소리 하나. 철수는 매일 묻는다", evidence_ids: ["e1"] },
        { key: "p2", text: "잔소리 둘. 철수는 영화 얘기만 한다", evidence_ids: ["e2"] },
        { key: "p3", text: "그래도 저녁마다 온다", evidence_ids: [] },
      ]);
    });
  });

  describe("v3.3 말버릇 반복 세기(checks.repeats)", () => {
    it("기준값", () => {
      expect(REPEAT_RULES).toEqual({ maxWords: 3, minChars: 2, maxChars: 6, top: 3, minCount: 2 });
    });

    it("가장 많이 되풀이된 짧은 구 상위 3개와 횟수. 긴 구가 짧은 구를 거의 다 덮으면 짧은 구는 뺀다. 이름·호칭·따옴표 인용·자리표시자는 세지 않는다", () => {
      const texts = [
        "철수는 또 늦었다. 다 보여. 그건 인정.",
        "민지가 \"다 보여 다 보여\" 하고 웃었다. 다 보여. 판정 나왔다.",
        "다 보여. 판정 나왔다. 그건 인정. {{stat:total}}개나 보냈다.",
        "철수는 철수다. 민찌는 민찌다. 민찌는 웃는다.",
      ];
      const out = repeatedPhrases(texts, ["철수", "민지", "민찌"]);
      // 같은 횟수면 긴 구, 그다음 가나다
      expect(out).toEqual([
        ["다 보여", 3],
        ["판정 나왔다", 2],
        ["그건 인정", 2],
      ]);
      // 2번 미만은 없다
      expect(repeatedPhrases(["한 번만 나온 말"], [])).toEqual([]);
    });

    it("검증 결과 checks에 repeats가 남고(되풀이가 있을 때만), 글은 지우지 않는다", () => {
      const r = run(
        report([
          sec("a", [para("p1", "저녁마다 이야기했다. 다 보여. 그건 인정.")]),
          sec("b", [para("p1", "주말에도 이야기했다. 다 보여. 그건 인정.")]),
        ]),
      );
      expect(r.status).toBe("done");
      expect(r.content?.checks?.repeats).toEqual([
        ["그건 인정", 2],
        ["이야기했다", 2],
        ["다 보여", 2],
      ]);
      expect(r.content?.sections.map((x) => x.paragraphs[0].text)).toEqual(["저녁마다 이야기했다. 다 보여. 그건 인정.", "주말에도 이야기했다. 다 보여. 그건 인정."]);
      expect(run(report([sec("a", [para("p1", "저녁마다 이야기했다")])])).content?.checks).not.toHaveProperty("repeats");
    });
  });

  it("truncated: 빠진 뒤쪽 필드에 기본값을 넣고, 결과는 partial", () => {
    const raw: Partial<Report> = report([sec("s", [para("p1", "저녁 대화가 이어져요")])]);
    delete raw.dek;
    expect(run(raw).status).toBe("failed");
    const r = run(raw, true);
    expect(r.status).toBe("partial");
    expect(r.content?.dek).toBe("");
    const head = { safety: { flag: "none" as const }, declined_topics: [] };
    expect(run(head, true).status).toBe("failed"); // 섹션 0개
    expect(run({ headline: "h" }, true).status).toBe("failed"); // safety 없음
    expect(run(null, true).status).toBe("failed");
  });
});
