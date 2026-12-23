import { describe, expect, it } from "vitest";
import type { BetaMessageStreamParams } from "@anthropic-ai/sdk/resources/beta/messages";
import { EPISODE_DEADLINE_MS, MAX_QUOTES_PER_REPORT, PROMPT_RESERVE_TOKENS, PROMPT_STATS_MAX_MONTHS, PROMPT_STATS_MAX_PEOPLE, TOKENS_PER_CHAR } from "@/lib/config";
import type { ChatMessage } from "@/lib/parse/parse";
import { buildPayload, legendText, type Payload } from "@/lib/payload/build";
import { STAT_PATHS } from "@/lib/stats/paths";
import { statsForPrompt } from "@/lib/stats/view";
import { syntheticGroupChat } from "@/test/syntheticChat";
import { CONCEPTS, DEFAULT_TONE, LADDER_NAME, LADDER_WHO, ladderWho, PICKABLE_TONES, type PickableTone, TONE_KEYS, TONE_LADDER, TONES, type Tone, toneLabelFor } from "./concepts";
import { memberCodes, readBlock } from "@/lib/payload/build";
import { isBanned } from "@/lib/payload/banned";
/** transcript에 한 줄이라도 쓴 범례 기호 */
const readCodes = (p: Payload) => readBlock(p.transcript).flatMap((l) => (l.type === "message" ? [l.code] : []));
import {
  buildRequests as allRequests,
  type CallPart,
  countRequest,
  DEADLINE_ESTIMATE,
  PARAGRAPH_MAX,
  PARAGRAPH_MIN,
  isPeoplePart,
  MAX_PEOPLE_CALLS,
  MIN_PERSON_MESSAGES,
  ONE_LINERS_CAP,
  PEOPLE_CAP,
  PEOPLE_PER_CALL,
  PROMPT_VERSION,
  peopleOrder,
  peopleShape,
  quoteShares,
  reportParts,
  requestMessages,
  SIGNATURES,
  signatureShare,
  TONE_EFFORT,
  speakerCount,
  VOLUME_FULL_FROM,
  VOLUME_SMALL_BELOW,
  VOLUMES,
  volumeTier,
} from "./prompt";
import { DEFAULT_REPORT_MAX_TOKENS, modelSettings } from "./settings";

/** 리포트를 나눠 쓰는 호출들. 결산 철이면 붙는 연말결산 호출(v4.5)은 섹션·분량이 없어 recap.test.ts가 따로 본다 */
const buildRequests = (...a: Parameters<typeof allRequests>) => allRequests(...a).filter((c) => c.part !== "recap");

/** KST 벽시계 → UTC epoch ms */
const kst = (d: number, h: number, mi: number) => Date.UTC(2026, 9, d, h, mi) - 9 * 3_600_000;

/** 철수·민지의 days일 대화(기본 사흘, 하루 2개). 예산이 넉넉해 전부 보낸다 */
function payload(concept: Payload["concept"] = "couple", tone: PickableTone = "fact", days = 3): Payload {
  const rows: [string, number, string][] = [];
  for (let d = 1; d <= days; d++) {
    rows.push(["철수", kst(d, 20, 0), "오늘 뭐해?"], ["민지", kst(d, 20, 5), "집에서 쉬는 중 ㅋㅋ"]);
  }
  const messages: ChatMessage[] = rows.map(([sender, ts, text], id) => ({ id, ts, sender, kind: "text", text, line: id + 1 }));
  return buildPayload({
    messages,
    tone,
    concept,
    kind: concept === "couple" ? "pair" : "group",
    tokenBudget: 1_000_000,
    tokensPerChar: 1,
  });
}

const text = (content: BetaMessageStreamParams["messages"][number]["content"]) =>
  typeof content === "string" ? content : content.map((b) => (b.type === "text" ? b.text : "")).join("");
const instructionOf = (r: BetaMessageStreamParams) => text(r.messages[1].content);
const systemOf = (r: BetaMessageStreamParams) => r.system as string;
/** 첫 호출(①)의 요청. system·데이터 블록·말투 줄 같은 호출끼리 같은 부분을 볼 때 쓴다 */
const buildRequest = (p: Payload, s?: Parameters<typeof buildRequests>[1]) => buildRequests(p, s)[0].req;
/** 그 몫 호출의 지시 */
const ins = (p: Payload, part: CallPart) => instructionOf(buildRequests(p).find((c) => c.part === part)!.req);
/** 리포트의 모든 호출 지시 */
const allIns = (p: Payload) => buildRequests(p).map((c) => instructionOf(c.req));
/** 범례 기호 목록 */
const codesOf = (p: Payload, names: string[]) => names.map((n) => memberCodes(p.members)[p.members.indexOf(n)]).join(", ");

/** 40명 × 60개월 단톡: 예산이 작아 전체 기간에서 골라 보낸다(v2.7: 혼자 보낸 사진·이모티콘을 빼고 600개(v3.3 멤버 최소 몫·최근 가중치 뒤 649 → 600), medium 분량) */
const bigPayload = (tone: PickableTone = "fact") =>
  buildPayload({ messages: syntheticGroupChat(40, 60), tone, concept: "group", kind: "group", tokenBudget: 20_000, tokensPerChar: 1 });
/** 같은 40명 단톡을 예산을 키워 더 많이 보낸다(full 분량) */
const hugePayload = (tone: PickableTone = "fact") =>
  buildPayload({ messages: syntheticGroupChat(40, 60), tone, concept: "group", kind: "group", tokenBudget: 200_000, tokensPerChar: 1 });
/** 1:1 800일 = 1,600개(full 분량) */
const longPair = (tone: PickableTone = "fact") => payload("couple", tone, 800);
/** n명 × months개월 단톡(예산이 넉넉해 전부 보낸다) */
const group = (n: number, months: number, tone: PickableTone = "fact") =>
  buildPayload({ messages: syntheticGroupChat(n, months), tone, concept: "group", kind: "group", tokenBudget: 1_000_000, tokensPerChar: 1 });
/** 8명 × 60개월(실측 방과 같은 크기, 사람마다 60개 이상) */
const eightPayload = (tone: PickableTone = "show") =>
  buildPayload({ messages: syntheticGroupChat(8, 60), tone, concept: "group", kind: "group", tokenBudget: 200_000, tokensPerChar: 1 });

describe("CONCEPTS·TONES", () => {
  it("컨셉 제목 2개, 받는 제3자 말투 9개(v2.3: 담임 선생님으로 합침, v3.4 쌍욕하는 감독, v3.7 팩폭하는 친구, v3.10 팬클럽 회장, v3.13 주책맞은 옆집 아줌마, 기본 fact)", () => {
    expect(CONCEPTS.group.title).toBe("친구·가족 단톡방");
    expect(CONCEPTS.couple.title).toBe("연애·썸");
    expect(PICKABLE_TONES).toEqual(["fact", "roast", "warm", "show", "docu", "detective", "spicy", "love", "nosy"]);
    expect(PICKABLE_TONES.map((t) => TONES[t].label)).toEqual(["잔소리하는 친구", "쌍욕하는 감독", "담임 선생님", "예능 MC 중계", "자연 다큐 내레이터", "탐정 사건 보고서", "팩폭하는 친구", "팬클럽 회장", "주책맞은 옆집 아줌마"]);
    expect(DEFAULT_TONE).toBe("fact");
    // 저장된 행이 가질 수 있는 키 10개(DB check·최근 목록, v3.4 roast, v3.7 spicy, v3.10 love, v3.13 nosy). 예전 record 리포트도 '담임 선생님'으로 보인다
    expect(TONE_KEYS).toEqual(["fact", "warm", "show", "docu", "detective", "record", "roast", "spicy", "love", "nosy"]);
    expect(TONES.record.label).toBe("담임 선생님");
  });

  it("v3.7 모든 말투의 예시 문단·시그니처는 금지 표현에 걸리지 않는다(예시가 지워질 말을 가르치지 않게)", () => {
    for (const t of PICKABLE_TONES) {
      const line = instructionOf(buildRequest(payload("couple", t))).split("\n")[1];
      const examples = line.split("예: ")[1].split(" 어느 말투든")[0];
      expect(isBanned(examples), `${t} 예시`).toBe(false);
      for (const sig of SIGNATURES[t]) expect(isBanned(sig), `${t} '${sig}'`).toBe(false);
    }
  });

  it("v3.7 욕의 세기는 말투 줄의 '욕:' 한 줄이 정한다: 위로·순한맛은 욕 없음, 보통맛·다큐·탐정은 가벼운 욕, 매운맛은 욕을 늘리지 않음(쌍욕 없음), 쌍욕은 가장 세다", () => {
    const swear = (t: PickableTone) => instructionOf(buildRequest(payload("couple", t))).split("\n")[1].split(" 욕: ")[1].split(" 예시처럼 통계 숫자는")[0];
    for (const t of ["warm", "show"] as const) {
      expect(swear(t), t).toMatch(/^이 말투는 욕·비속어(?:·낮춤말을|를) (?:한 마디도 )?쓰지 않는다/);
    }
    for (const t of ["fact", "docu", "detective"] as const) expect(swear(t), t).toBe("친구끼리 웃자고 하는 정도의 가벼운 욕까지 된다.");
    // report-24(2026-12-03 사용자: 쌍욕 없이 격한 말·돌려까기로): 매운맛은 욕으로 맵게 하지 않는다
    expect(swear("spicy")).toContain("매운맛은 욕이 아니라 격한 말과 돌려까기로 맵다. 욕은 친구끼리 웃자고 하는 가벼운 정도까지만 되고 맵기를 내려고 섞지 않는다.");
    expect(swear("spicy")).not.toContain("툭툭");
    expect(swear("spicy")).toContain("씨발·좆·개새끼 같은 쌍욕은 감독 몫이라 쓰지 않는다");
    expect(swear("roast")).toContain("모든 말투 중 가장 세다");
    // 금지 표현 범주 줄은 매운맛·쌍욕에만(매운맛은 report-24부터 욕을 세게 쓰지 않아도 격한 말이 장애 비유 등으로 번지지 않게 둔다)
    for (const t of PICKABLE_TONES) {
      expect(swear(t).includes("욕이 아니라 금지 표현이라 쓰지 않는다"), t).toBe(t === "spicy" || t === "roast");
    }
    // 위로·순한맛의 인물 설명에도 욕을 허락하는 말이 없다(같은 줄에서 부딪히지 않게)
    for (const t of ["warm", "show"] as const) {
      const line = instructionOf(buildRequest(payload("couple", t))).split("\n")[1];
      expect(line, t).not.toMatch(/욕도 (웃자고 하는 정도면 )?된다|욕까지 된다/);
    }
  });

  it("report-24 매운맛은 쌍욕 없이 격한 말·돌려까기로 맵다: 인물 설명이 그 둘을 정하고, 예시에도 욕이 없고, 판정 견본에 순위 틀(1인자)이 없다", () => {
    const line = instructionOf(buildRequest(payload("group", "spicy"))).split("\n")[1];
    const persona = line.split(" 판정: ")[0];
    for (const w of ["맵기는 욕이 아니라 말의 날에서 나온다", "격한 말로 대놓고 비난하고", "칭찬하는 척 시작해 끝에서 뒤집는 돌려까기", "없는 횟수를 지어내지 않는다"]) expect(persona).toContain(w);
    expect(persona).toContain("케미 온도 한 줄, dek도 정·걱정·못 놓는 사이로 풀지 않고");
    const examples = line.split("예: ")[1].split(" 어느 말투든")[0];
    expect(examples).not.toMatch(/존나|미친|지랄|노답|호구|찐따|개뿔|씨발|좆|새끼/);
    expect(examples).toContain("한심하다");
    const judge = line.split(" 판정: ")[1].split(" 예: ")[0];
    expect(judge).not.toMatch(/1인자|1순위|이 방 .*주범은/);
    expect(judge).toContain("장점처럼 보이는 행동");
    // 구성 줄: 문단 끝 쐐기는 격한 말·돌려까기, 별명·단정은 섹션에 한 번
    const people = ins(payload("group", "spicy"), "people");
    expect(people).toContain("별명이나 단정은 섹션에 한 번만 넣고");
    expect(people).toContain("격한 말이나 돌려까기로 쐐기(숫자는 장면을 받칠 때만)");
    expect(people).not.toContain("숫자나 팩트로 쐐기");
    // 방 전체 습관(spicy_room)·그 밖의 멤버(spicy_others) 줄도 판정 도장 대신 맺는 모양을 바꾼다(감독 줄에는 '숫자나 팩트로 박는 쐐기'가 남아 매운맛에만 건다)
    const all = allIns(hugePayload("spicy")).join("\n");
    expect(all).toContain("습관마다 맺는 모양을 바꾼다(격한 한마디, 돌려까기, 멤버가 한 말 되받기)");
    expect(all).toContain("격한 말이나 돌려까기로 박는 쐐기");
    expect(all).not.toContain("판정 한마디로 쐐기");
    expect(all).not.toContain("숫자나 팩트로 박는 쐐기");
  });

  it("report-26 보통맛·매운맛은 거침없는 '~다'로 맺는다: 말끝 줄이 있고, 예시·판정 견본·시그니처에 입말 반말 맺음이 없다", () => {
    const blunt = "말끝은 '~했다'·'~이다'·'~한다'로 끊어 치고, 따져 물을 땐 '~냐'로 쓴다. 입말 '~했어'·'~야'·'~잖아'로 늘어지지 않는다. 거침없이 쓴다:";
    for (const t of ["fact", "spicy"] as const) {
      const line = instructionOf(buildRequest(payload("group", t))).split("\n")[1];
      const persona = line.split(" 판정: ")[0];
      expect(persona, t).toContain("거침없는 반말 평서문");
      expect(persona, t).not.toContain("친구한테 말하듯 입으로 하는 반말");
      expect(persona, t).toContain(blunt);
      // report-24의 해설 틀로 운을 떼지 않고, 얼버무림·단서를 달지 않는다
      expect(persona, t).toContain("같은 해설 틀로 운을 떼지 않고, 판정부터 꽂은 뒤 장면과 인용을 들이민다.");
      expect(persona, t).toContain("'~인 것 같다'·'~에 가깝다'·'~하는 사람 같다'·'아마'·'조금' 같은 얼버무림이나 '물론 ~지만' 같은 단서는 달지 않는다.");
      expect(persona, t).toContain("dek·케미 온도 한 줄·관계 카드·페르소나 문장도 같은 말끝으로 쓴다.");
      // 말끝 줄은 멤버에게 시키는 '~해라'를 허락하지 않는다(3인칭 관찰자와 부딪힌다. report-28은 오히려 막는다)
      expect(persona, t).not.toMatch(/다그칠 땐 '~해라'|'~해라'로 쓴다/);
      // 예시 문장은 '~다'(또는 따져 묻는 '~냐', 명사 끊기)로 맺고 입말 반말로 맺지 않는다(예시가 말끝을 가장 세게 끈다)
      const examples = line.split("예: ")[1].split(" 어느 말투든")[0];
      const ends = examples.split(/(?<=[.?!])\s+/).map((x) => x.replace(/["\s/]+$/g, ""));
      expect(ends.length, t).toBeGreaterThan(10);
      for (const e of ends) expect(e, `${t} 예시 말끝`).not.toMatch(/(?:어|야|지|잖아|거든|더라|네|게)[.?!]?$/);
      expect(ends.filter((e) => /다[.?!]?$/.test(e)).length / ends.length, t).toBeGreaterThan(0.7);
      expect(examples, t).not.toMatch(/대표적이다|라는 거다|라는 점이다|것 같다|아마/);
      const judge = line.split(" 판정: ")[1].split(" 예: ")[0];
      expect(judge, t).not.toMatch(/<이름>이야'/);
      for (const sig of SIGNATURES[t]) expect(sig, `${t} 시그니처`).not.toMatch(/(?:어|야|잖아|게)$/);
      // 사람 호출의 잔소리·팩폭 한마디 견본도 '~다'
      expect(ins(hugePayload(t), "people"), t).toContain("(예: 답장은 하는데 대답은 안 한다)");
    }
    // 다른 말투는 그대로다(쌍욕 감독·담임·MC·내레이터·탐정에는 붙지 않는다)
    for (const t of ["roast", "warm", "show", "docu", "detective"] as const) {
      const line = instructionOf(buildRequest(payload("group", t))).split("\n")[1];
      expect(line, t).not.toContain(blunt);
      expect(line, t).not.toContain("거침없는 반말 평서문");
    }
  });

  it("report-27 보통맛·매운맛 방 전체 섹션은 습관에 번호를 붙이지 않고 판정 한 줄로 연다(report-24~26 실측: '첫 번째 습관은 ~거다')", () => {
    const opening = "습관에 첫 번째·두 번째 같은 번호를 붙이지 않고 '~하는 습관은 ~거다'로 운을 떼지 않는다: 문단마다 그 습관을 꼬집는 판정 한 줄로 바로 연다.";
    for (const t of ["fact", "spicy"] as const) {
      const all = allIns(hugePayload(t)).join("\n");
      expect(all, t).toContain(opening);
      // 방 전체 줄 한 곳에만 붙는다(사람 섹션 줄에는 원래 번호 금지가 있다)
      expect(all.split(opening).length - 1, t).toBe(1);
      expect(all, t).toMatch(new RegExp(`방 전체에 하는 (?:잔소리로|팩폭으로) 쓴다\\.[^\\n]*${opening.slice(0, 20)}`));
    }
    // 다른 말투의 방 전체 줄은 그대로다
    for (const t of ["roast", "warm", "show", "docu", "detective"] as const) expect(allIns(hugePayload(t)).join("\n"), t).not.toContain(opening);
  });

  it("report-28 보통맛·매운맛은 마무리 말고는 멤버를 3인칭으로 쓴다(report-27 실측: 제목 '<이름>, 너는 ~애다'·본문 '너도 ~말해라')", () => {
    const third = "마무리 섹션 말고는 dek·제목·본문 모두 멤버를 이름으로 3인칭으로 쓰고, '너'·'네'·'너희'로 부르거나 '~해라'로 시키지 않는다.";
    for (const t of ["fact", "spicy"] as const) {
      const persona = instructionOf(buildRequest(payload("group", t))).split("\n")[1].split(" 판정: ")[0];
      expect(persona, t).toContain(third);
      // 말끝 줄 바로 뒤에 붙는다
      expect(persona, t).toContain("페르소나 문장도 같은 말끝으로 쓴다. 잔소리·팩폭은 방 밖에서 그 사람을 두고 하는 말이다:");
    }
    const people = ins(hugePayload("fact"), "people");
    expect(people).toContain("제목은 그 사람 이름을 주어로 쓴 잔소리 한 줄.");
    expect(people).not.toContain("그 사람에게 하는 잔소리 한 줄");
    // 마무리는 여전히 말을 걸어도 된다(CLOSING_ADDRESS)
    expect(ins(hugePayload("fact"), "outro")).toContain("이 섹션만 방 밖의 관찰자가 멤버들을 이름으로 불러 모두에게 직접 말을 건네도 된다");
    for (const t of ["roast", "warm", "show", "docu", "detective"] as const) {
      expect(instructionOf(buildRequest(payload("group", t))), t).not.toContain(third);
    }
  });

  it("report-24 예시 판정 문구를 구성 줄에 두지 않는다(매운맛·감독 헤드라인이 그 문구를 베꼈다). 마무리는 관계 카드도 정으로 맺지 않는다", () => {
    for (const t of ["spicy", "roast"] as const) {
      const all = allIns(longPair(t)).join("\n");
      for (const copied of ["말은 존나 많은데", "(예: 말은 많고", "(예: 이 방 최고의 말만 많은 방)", "(예: 이 팀 최악의 구멍)", "실행은 없는 방", "득점은 좆도 없는 팀"]) {
        expect(all, `${t} ${copied}`).not.toContain(copied);
      }
      expect(ins(longPair(t), "outro"), t).toContain("관계 카드(to_each_other·conflict)도 정·걱정");
    }
  });

  it("report-24 모든 말투 줄: 틀려도 좋은 것은 판정뿐(누가 한 말인지·겪은 일은 대화대로), 예시는 모양만. 사람 호출은 명대사를 기간 전체에서 고른다", () => {
    for (const t of PICKABLE_TONES) {
      const line = instructionOf(buildRequest(payload("couple", t))).split("\n")[1];
      // report-32: 애정·위로는 제 꼬리(SOFT_COMMON)로 같은 규칙을 말한다
      expect(line, t).toContain(
        t === "love" || t === "warm"
          ? "틀려도 좋은 것은 판정뿐이다: 멤버가 겪은 일(결혼·출산·이직), 경기·약속의 결과, 언제 있었는지, 누가 한 말인지, 몇 번 했는지는 대화에 보인 대로만 쓴다."
          : "틀려도 좋은 것은 판정뿐이다: 결혼·출산·이직처럼 멤버가 겪은 일, 경기·약속의 결과, 언제 있었는지, 누가 한 말인지는 대화에 보인 것만 쓴다.",
      );
      expect(line.endsWith("예시와 구성 줄의 (예: …)는 모양만 보여 준다: 그 문장·비유·판정 문구를 헤드라인·제목·문단에 그대로 옮기지 않고 이 방 대화의 장면과 말로 새로 짓는다."), t).toBe(true);
      // report-32: 명대사 고르는 법은 사람 호출의 따로 한 줄(줄 그대로·m번호, 기간 전체에서 되풀이한 말이나 방이 크게 반응한 말)
      // report-36: 줄 그대로·m번호 대조 문구는 생각을 길게 했다(report-34 애정 개인별 호출 생각 19,590토큰) → report-31까지의 문구, 3개
      expect(ins(payload("group", t), "people"), t).toContain("명대사(persona.quotes): 아래 분량 줄의 근거 인용 개수와 따로 사람마다 3개를 채운다");
      expect(ins(payload("group", t), "people"), t).not.toMatch(/m번호와 함께|여덟 글자/);
      // report-33: '줄을 훑어'·'먼저 고른다'는 대화를 뒤지게 해 생각이 길어졌다(report-32 애정 실측)
      expect(ins(payload("group", t), "people"), t).not.toMatch(/줄을 훑어|먼저 고른다|줄을 못 찾은/);
      expect(ins(payload("group", t), "people"), t).toContain("기간 전체에서 그 사람이 되풀이한 말이나 방이 크게 반응한 말을 고르고, 대화 첫머리의 인사나 한두 글자 대답(야·응 같은 것)은 고르지 않는다.");
    }
  });

  it("v3.10 말투 6단계(맵기 5단계에서): 고르기 화면 순서(사랑스러운 것 → 센 것)와 단계 이름·짧은 인물. 사다리 ⊂ 받는 말투 ⊂ 저장 키, 기본(잔소리)은 사다리 안", () => {
    expect(TONE_LADDER).toEqual(["love", "warm", "show", "nosy", "fact", "spicy", "roast"]);
    expect(TONE_LADDER.map((t) => `${LADDER_NAME[t]} · ${LADDER_WHO[t]}`)).toEqual([
      "애정 · 팬클럽 회장",
      "위로 · 담임 선생님",
      "중계 · 예능 MC",
      "주책 · 옆집 아줌마",
      "잔소리 · 오랜 친구",
      "매운맛 · 팩폭하는 친구",
      "쌍욕 · 감독",
    ]);
    // 표지·공유·OG의 인물 이름은 그대로다(고르기 화면만 바뀐다)
    expect(TONE_LADDER.map((t) => TONES[t].label)).toEqual(["팬클럽 회장", "담임 선생님", "예능 MC 중계", "주책맞은 옆집 아줌마", "잔소리하는 친구", "팩폭하는 친구", "쌍욕하는 감독"]);
    for (const t of TONE_LADDER) expect(PICKABLE_TONES).toContain(t);
    for (const t of PICKABLE_TONES) expect(TONE_KEYS).toContain(t);
    expect(TONE_LADDER).toContain(DEFAULT_TONE);
    expect(DEFAULT_TONE).toBe("fact");
  });

  it("v3.10 애정(팬클럽 회장): 들뜬 해요체로 덕질, 욕·놀림·조언 없음, 친구·가족은 연애 감정으로 몰지 않음, 구성은 공지 → 입덕 포인트 → 최애 카드 → 한 줄 영업 → 팬레터", () => {
    expect(TONES.love.parts.map((x) => [x.key, x.title, x.stage])).toEqual([
      ["love_open", "팬카페 개설 공지", "intro"],
      ["love_room", "이 방 입덕 포인트", "intro"],
      ["love_cards", "멤버별 최애 카드", "people"],
      ["love_others", "그 밖의 멤버 한 줄 영업", "others"],
      ["love_letter", "팬레터", "outro"],
    ]);
    const style = ins(payload("group", "love"), "intro").split("\n")[1];
    expect(style.startsWith("팬클럽 회장.")).toBe(true);
    for (const w of ["최애처럼 덕질한다", "들뜬 해요체", "멤버는 늘 이름으로 부르는 3인칭이다(팬레터 말고는 멤버에게 말을 걸지 않는다)", "조언·당부·잔소리는 하지 않는다", "놀림·디스는 없고"]) {
      expect(style).toContain(w);
    }
    // report-32(Fable 검토): 위로(담임)와 가른다 — 챙김 대신 버릇 덕질, 반장·확정 판정 대신 입덕 포인트·애칭(순위 없음), 공통 꼬리 대신 제 꼬리
    expect(style).toContain("입덕 포인트는 다정함만이 아니다: 웃긴 말, 엉뚱한 말버릇, 뜬금없는 사진, 혼자 이어 가는 말 같은 그 사람만의 버릇도 입덕 포인트다.");
    // report-33(report-32 첫 실측 partial, 출력 6.5배): 대화를 뒤지게 하는 말(먼저 찾는다·오타)을 빼고 effort low
    expect(style).not.toMatch(/먼저 찾는다|오타/);
    // report-42: '다른 데서 찾는다'로 실측한 인트로가 생각 25,914토큰(205초) → 말투 줄에 대화를 뒤지게 하는 '찾는다'·'찾으며'를 두지 않는다
    expect(style.split(" 예: ")[0]).not.toMatch(/찾는다|찾으며|찾아/);
    // report-34(report-33 실측: 269초·문장 평균 37자·'회장은' 16번·'첫 번째 입덕 포인트')
    expect(style).toContain("회장은 자기를 섹션에 한 번까지만 부르고, 나머지 문장은 주어 없이 쓴다.");
    // report-41(11명 단톡 실측: 문장 299개 중 296개가 '~요', '~이에요' 64번, 물음표 1·느낌표 0): 짧게 끊으라는 말 대신 길이·말끝을 섞는다
    expect(style).not.toContain("문장은 짧게 끊는다");
    expect(style).toContain("문장 길이를 섞는다: 장면을 풀어 쓴 문장 사이에 짧은 감탄을 끼운다. 해요체 안에서도 말끝을 돌려 쓰고, 같은 말끝을 세 문장 넘게 잇지 않는다.");
    // report-37: '첫 번째·두 번째 같은 번호를 붙이지 않고'를 그대로 따라 썼다('첫 번째 포인트라는 말 없이 바로 가요') → 낱말 없이 여는 법만
    // report-42(report-41 실측: 방 섹션이 '첫 번째·두 번째·세 번째 포인트'로 셌다): '포인트를 문단 하나에 하나씩' 대신 문단마다 다른 장면
    expect(ins(hugePayload("love"), "intro")).toContain("을 문단마다 다른 장면으로, 인용과 함께. 문단은 그 장면을 짚는 감탄이나 장면 묘사로 바로 연다.");
    expect(ins(hugePayload("love"), "intro")).not.toMatch(/- love_room 「[^」]*」: [^\n]*(하나에 하나씩|포인트)/);
    expect(ins(hugePayload("love"), "intro")).not.toContain("첫 번째·두 번째");
    expect(style).toContain("판정: 회장은 멤버마다 입덕 포인트 하나와 팬덤 애칭 하나를 망설임 없이 정해 준다");
    expect(style).toContain("순위는 매기지 않는다: 모두가 최애다.");
    expect(style).toContain("친구·가족 방에서는 두 사람을 짝으로 엮거나 누가 누구를 좋아한다고 짐작하지 않고, 케미 온도 한 줄도 방 전체의 사이로 쓴다(연애·썸 방만 둘의 설렘을 덕질한다).");
    const examples = style.split("예: ")[1].split(" 어느 말투든")[0];
    expect(examples).not.toMatch(/반장|확정|챙기|아끼/);
    // report-41: 예시가 말끝을 가장 세게 끈다 — '~이에요'는 한 번, 말끝이 다섯 가지 이상, 물음표·느낌표가 하나씩은 있다
    const exEnds = examples.replace(/“<원문 그대로>”/g, "").split(/(?<=[.?!])\s+/).map((x) => x.replace(/["\s/]+$/g, "")).filter((x) => x !== "");
    expect(exEnds.filter((e) => /이에요[.?!]?$/.test(e))).toHaveLength(1);
    expect(new Set(exEnds.map((e) => e.replace(/[.?!]$/, "").slice(-2))).size).toBeGreaterThanOrEqual(5);
    expect(examples).toMatch(/\?/);
    expect(examples).toMatch(/!/);
    // report-42: 예시의 '이유랍니다'를 따라 '~답니다'가 16번 나왔다 → 예시에 두드러진 말끝(~답니다·~랍니다)을 두지 않는다
    expect(examples).not.toMatch(/답니다|랍니다/);
    // 사람마다 '먼저 챙긴다'로 부지런함만 칭찬했다(report-41 '먼저' 21번) → 사랑스러운 까닭을 사람마다 다른 데서
    expect(style).toContain("사랑스러운 까닭은 사람마다 다르게 그린다: 부지런함이나 빠른 반응만 칭찬하지 않고 말투·웃음·엉뚱함·다정함도 칭찬하며, 같은 칭찬을 사람마다 되풀이하지 않는다.");
    // system의 행동 패턴 목록이 '누가 먼저'를 견본으로 보이지 않는다
    expect(systemOf(buildRequest(hugePayload("love")))).not.toContain("누가 먼저");
    // 공통 꼬리의 놀림·연애 감정 추측·순위 허용이 애정에는 없다
    for (const gone of ["속마음·호감·연애 감정 추측", "호감·케미 점수와 순위", "놀림·별명도 된다"]) expect(style).not.toContain(gone);
    expect(style).toContain("욕: 이 말투는 욕·비속어·낮춤말을 한 마디도 쓰지 않고, 놀림·디스도 하지 않는다.");
    // 잔소리·팩폭 전용 줄(반말 말끝·3인칭 잔소리)은 붙지 않는다
    expect(style).not.toContain("잔소리·팩폭은 방 밖에서");
    const people = ins(hugePayload("love"), "people");
    expect(people).toContain("제목은 그 사람 이름을 주어로 쓴 사랑스러운 한 줄");
    expect(people).toContain("입덕 포인트가 보인 장면과 근거 인용, 그 말에 돌아온 답 → 그 사람만의 버릇(말버릇·이모티콘·시간대) → 팬덤 애칭. 사람마다 순서를 바꾼다.");
    expect(people).toContain("아쉬운 점·조언·당부는 쓰지 않는다.");
    const outro = ins(hugePayload("love"), "outro");
    expect(outro).toContain("회장이 이 방에 쓰는 팬레터.");
    expect(outro).toContain("칭찬·당부·응원하는 편지가 되면 안 된다.");
    expect(outro).toContain("이 방이 어떤 방인지 한 줄로 맺는다.");
    expect(outro).toContain("이 섹션만 방 밖의 관찰자가 멤버들을 이름으로 불러 모두에게 직접 말을 건네도 된다");
    expect(SIGNATURES.love).toEqual(["입덕 포인트", "사랑둥이", "귀여워요", "직캠감"]);
  });

  it("v3.12 애정은 방 종류로 갈린다: 개인톡(연애·썸)은 연애 상담사(설렘 신호 → 처방전), 단톡은 팬클럽 회장. 키는 같고 제목·지시·시그니처·꼬리만 다르다", () => {
    expect(toneLabelFor("love", "couple")).toBe("연애 상담사");
    expect(toneLabelFor("love", "group")).toBe("팬클럽 회장");
    expect(toneLabelFor("fact", "couple")).toBe("잔소리하는 친구");
    expect(ladderWho("love", "couple")).toBe("연애 상담사");
    expect(ladderWho("love", "group")).toBe("팬클럽 회장");
    expect(ladderWho("show", "couple")).toBe("예능 MC");

    const couple = payload("couple", "love");
    const intro = ins(couple, "intro");
    const style = intro.split("\n")[1];
    expect(intro.startsWith("말투: 연애 상담사\n")).toBe(true);
    for (const w of ["연애 상담사가 상담 기록을 정리하듯", "설렘 신호를 읽어 준다", "누가 선톡을 하는지, 답장이 얼마나 빨리 오는지, 새벽까지 이어진 대화, 서로 부르는 호칭", "두 사람이 가족이나 친구 사이로 분명히 보이면 연애로 몰지 않고 서로 아끼는 신호로 읽는다."]) {
      expect(style).toContain(w);
    }
    // 팬클럽 말투·덕질 어휘는 개인톡 애정에 없다
    for (const gone of ["팬클럽", "덕질", "입덕 포인트", "직캠"]) expect(style).not.toContain(gone);
    // 대화를 뒤지게 하는 말은 없다(report-33)
    expect(style).not.toMatch(/찾는다|훑어/);
    expect(reportParts(couple).intro.map((x) => x.title)).toEqual(["상담 접수"]);
    const big = longPair("love");
    const parts = reportParts(big);
    expect([...parts.intro, parts.people, ...parts.outro].map((x) => [x.key, x.title])).toEqual([
      ["love_open", "상담 접수"],
      ["love_room", "두 사람의 설렘 신호"],
      ["love_cards", "사람별 연애 성향"],
      ["love_letter", "상담 처방전"],
    ]);
    const outro = ins(big, "outro");
    expect(outro).toContain("상담사가 두 사람에게 건네는 처방전.");
    expect(outro).toContain("훈계나 잔소리가 되면 안 된다.");
    const habit = intro.split("\n").find((l) => l.startsWith("말버릇: "))!;
    expect(habit).toContain("('상담 기록에 적어 둘게요', '별표 세 개', '확률이 높아요')");

    // 단톡 애정은 팬클럽 회장 그대로
    const group = ins(hugePayload("love"), "intro");
    expect(group.startsWith("말투: 팬클럽 회장\n")).toBe(true);
    expect(group).toContain("입덕 포인트");
    expect(group).not.toContain("연애 상담사");
  });

  it("v3.13 주책(주책맞은 옆집 아줌마): 감탄사·아줌마 입말로 소문, 오지랖은 결혼·출산·외모·돈까지 선 넘어도 된다(report-39), 단톡에선 짝 엮기 없음, 욕 없음, 듣는 사람에게 말 걸지 않음", () => {
    expect(TONES.nosy.parts.map((x) => [x.key, x.title, x.stage])).toEqual([
      ["nosy_open", "동네에 퍼진 소문", "intro"],
      ["nosy_room", "이 방 사람들 사는 얘기", "intro"],
      ["nosy_cards", "사람별 소문", "people"],
      ["nosy_others", "그 밖의 사람들 한 줄 소문", "others"],
      ["nosy_last", "아줌마의 마지막 오지랖", "outro"],
    ]);
    const style = ins(hugePayload("nosy"), "intro").split("\n")[1];
    expect(style.startsWith("주책맞은 옆집 아줌마.")).toBe(true);
    for (const w of [
      "동네에 소문을 내듯 수다를 떤다",
      "'~했다니까'·'~하더라고'·'~라잖아' 같은 아줌마 입말",
      "감탄사는 문단에 하나까지",
      "수다를 듣는 사람에게 '얘'·'너'로 말을 걸지 않는다",
      "밥·잠·건강은 물론 결혼·출산·외모·돈·직장까지 눈치 없이 참견하고, 선을 넘는 참견과 놀림도 된다",
      "누가 결혼·출산·이직을 했다는 사실은 대화에 보인 것만 쓰고, 보이지 않은 일은 '~한다더라' 같은 짐작이나 참견('장가는 언제 간대')으로만 쓴다.",
      "친구·가족 방에서는 멤버를 짝으로 엮지 않는다",
    ]) {
      expect(style).toContain(w);
    }
    expect(style).toContain("욕: 이 말투는 욕을 쓰지 않는다.");
    expect(ins(hugePayload("nosy"), "people")).toContain("제목은 그 사람 이름을 주어로 쓴 소문 한 줄");
    expect(ins(hugePayload("nosy"), "outro")).toContain("아줌마가 멤버들 이름을 부르며 늘어놓는 마지막 오지랖.");
    expect(ins(hugePayload("nosy"), "outro")).toContain("선 넘는 오지랖 섞인 덕담 한 줄씩(결혼·출산·외모·돈 참견까지)");
    expect(style).not.toContain("건드리지 않는다");
    expect(SIGNATURES.nosy).toEqual(["어머어머", "세상에", "내가 다 봤다니까", "소문 다 났어"]);
    // 생각을 길게 하는 말('찾는다'·'훑어')은 없고 effort는 기본(medium)
    expect(style).not.toMatch(/찾는다|훑어/);
    expect(TONE_EFFORT.nosy).toBeUndefined();
  });

  it("report-20 감독: 세는 규칙 없이 돌려 쓸 욕 목록, 문장마다 쌍욕, 끝에 정을 남기는 반전 금지, 제목에 이름. 생각은 low", () => {
    const p = payload("group", "roast");
    const style = ins(p, "intro").split("\n")[1];
    expect(style).toContain("문장마다 쌍욕이 하나는 들어가고");
    expect(style).toContain("존나와 새끼 둘만 계속 쓰지 않는다");
    expect(style).not.toContain("한 번씩만");
    expect(style).toContain("섹션의 마지막 문장과 케미 온도 한 줄까지 벌칙이나 쌍욕으로 맺는다");
    expect(ins(p, "people")).toContain("제목은 그 선수 이름이 들어간 쌍욕 섞인 혹평 한 줄.");
    expect(ins(p, "outro")).toContain("'아까워서 방출은 안 한다' 같은 말로 풀지 않고, 마지막 문장도 벌칙이나 쌍욕으로 끝낸다.");
    // 감독만 effort low(env가 high여도), 다른 말투는 env 그대로
    const s = { model: "claude-sonnet-5-5", maxTokens: 32_000, effort: "high" as const, inputBudget: 700_000 };
    for (const c of buildRequests(p, s)) expect(c.req.output_config?.effort).toBe("low");
    for (const c of buildRequests(payload("group", "fact"), s)) expect(c.req.output_config?.effort).toBe("high");
  });

  it("v2.4: 모든 말투가 인트로 종합 → 개인별(people·others) → 마무리 뼈대다. 키는 말투끼리 겹치지 않는다", () => {
    const titles = (t: Tone) => TONES[t].parts.map((p) => p.title);
    expect(titles("fact")).toEqual(["첫 잔소리", "이 방 전체에 하는 잔소리", "사람별 잔소리 카드", "그 밖의 멤버 한 줄 잔소리", "마지막 한마디"]);
    expect(titles("roast")).toEqual(["라커룸 소집", "전원 집합", "선수별 혹평", "벤치 멤버 한 소리씩", "최종 명단 발표"]);
    expect(titles("warm")).toEqual(["학급 개요", "이 반의 좋은 습관", "학생별 종합 의견", "그 밖의 학생들", "서로에게 건네는 조언", "담임의 편지"]);
    expect(titles("show")).toEqual(["오프닝", "하이라이트 VCR", "출연자 소개", "그 밖의 출연자", "이 방 시상식", "클로징"]);
    expect(titles("docu")).toEqual(["서식지", "계절의 변화", "개체별 관찰", "그 밖의 개체들", "결정적 장면", "내레이션 마무리"]);
    expect(titles("detective")).toEqual(["사건 개요", "사건 재구성", "관련자 프로필", "그 밖의 관련자", "미해결 의문", "수사 결론"]);
    // 예전 warm 행과 이어지게 키(care_*)는 그대로
    expect(TONES.warm.parts.map((p) => p.key)).toEqual(["care_open", "care_habits", "care_people", "care_others", "care_advice", "care_letter"]);
    // 예전 record 행 전용 구성(고를 수 없다)
    expect(titles("record")).toEqual(["학급 개요", "학생별 행동 특성 및 종합 의견", "출결·참여 특기사항", "담임 총평"]);
    const order = ["intro", "people", "others", "outro"];
    for (const t of PICKABLE_TONES) {
      const stages = TONES[t].parts.map((p) => p.stage);
      // 자리 순서를 지키고, 인트로·마무리는 1~2개, 개인별·그 밖의 멤버는 하나씩
      expect(stages).toEqual([...stages].sort((x, y) => order.indexOf(x) - order.indexOf(y)));
      for (const [stage, lo, hi] of [["intro", 1, 2], ["people", 1, 1], ["others", 1, 1], ["outro", 1, 2]] as const) {
        const n = stages.filter((x) => x === stage).length;
        expect(n, `${t} ${stage}`).toBeGreaterThanOrEqual(lo);
        expect(n, `${t} ${stage}`).toBeLessThanOrEqual(hi);
      }
    }
    const keys = TONE_KEYS.flatMap((t) => TONES[t].parts.map((p) => p.key));
    expect(new Set(keys).size).toBe(keys.length);
    // 예전 컨셉 구성 키(chronicle·letter…)와 v2.3까지의 증거물 목록은 어느 말투에도 없다
    for (const old of ["chronicle", "characters", "scenes", "rhythm", "map", "first", "shift", "letter", "case_exhibits"]) expect(keys).not.toContain(old);
  });

  it("v3.3 개인별 섹션 수: 말한 사람 중 메시지 30개 이상인 상위 12명, 그다음(메시지가 적은 사람 포함) 많아야 12명을 others 섹션에서 한 문단씩", () => {
    expect([PEOPLE_CAP, ONE_LINERS_CAP, MIN_PERSON_MESSAGES, PEOPLE_PER_CALL, MAX_PEOPLE_CALLS]).toEqual([12, 12, 30, 2, 6]);
    expect(peopleShape(payload())).toEqual({ persons: 2, others: 0 });
    // 40명: 12명 섹션 + 그다음 12명 한 문단(v3.3: <stats> 밖이어도 <conversation>에 줄이 있으면)
    expect(peopleShape(hugePayload())).toEqual({ persons: 12, others: 12 });
    const eight = eightPayload();
    expect(peopleShape(eight)).toEqual({ persons: 8, others: 0 });
    const three = group(3, 30, "warm");
    expect(peopleShape(three)).toEqual({ persons: 3, others: 0 });
    // 메시지가 30개 미만인 멤버는 섹션 대신 한 문단: 8명 × 4개월은 한 사람(월 8개 × 4 = 32개)만 섹션을 받는다
    const short = group(8, 4);
    const counts = (who: number[]) => who.map((i) => short.stats.byPerson[short.members[i]]);
    expect(peopleShape(short)).toEqual({ persons: 1, others: 7 });
    expect(Math.min(...counts(peopleOrder(short).persons))).toBeGreaterThanOrEqual(MIN_PERSON_MESSAGES);
    expect(Math.max(...counts(peopleOrder(short).others))).toBeLessThan(MIN_PERSON_MESSAGES);
    // 모두 30개 미만이면 섹션 없이 others만
    expect(peopleShape(group(3, 2))).toEqual({ persons: 0, others: 3 });
    // 1:1은 메시지가 적어도 두 사람 모두 섹션
    expect(peopleShape(payload("couple", "fact", 1))).toEqual({ persons: 2, others: 0 });
    // others 구성은 그다음 순위가 있을 때만, small은 인트로·마무리를 하나씩(첫 intro·마지막 outro)
    expect(reportParts(short).others?.key).toBe("nag_others");
    // 사람은 메시지 많은 순(statsForPrompt와 같은 순서)이고 말한 사람만
    const order = peopleOrder(hugePayload());
    const huge = hugePayload();
    const n = (who: number[]) => who.map((i) => huge.stats.byPerson[huge.members[i]]);
    expect(n(order.persons)).toEqual([...n(order.persons)].sort((a, b) => b - a));
    expect(Math.min(...n(order.persons))).toBeGreaterThanOrEqual(Math.max(...n(order.others)));
    expect(reportParts(three).others).toBeUndefined();
    const small = reportParts(payload("couple", "show"));
    expect([small.intro.map((p) => p.key), small.outro.map((p) => p.key)]).toEqual([["show_open"], ["show_close"]]);
    const full = reportParts(hugePayload("show"));
    expect([full.intro.map((p) => p.key), full.people.key, full.outro.map((p) => p.key)]).toEqual([["show_open", "show_vcr"], "show_cast", ["show_corner", "show_close"]]);
  });
});

describe("buildRequest", () => {
  it("v4.0 출력 스키마는 표준 키워드만 쓴다(Sonnet 5.6은 모르는 키워드를 400으로 막는다)", () => {
    const format = buildRequests(payload())[0].req.output_config!.format as unknown as { schema: Record<string, unknown> };
    const used = new Set<string>();
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!node || typeof node !== "object") return;
      for (const [k, v] of Object.entries(node)) {
        used.add(k);
        // properties·$defs의 키는 키워드가 아니라 이름이다
        if (k === "properties" || k === "$defs") Object.values(v as object).forEach(walk);
        else walk(v);
      }
    };
    walk(format.schema);
    const allowed = ["$schema", "$defs", "$ref", "type", "properties", "required", "additionalProperties", "items", "enum", "const", "anyOf", "description"];
    expect([...used].filter((k) => !allowed.includes(k))).toEqual([]);
    expect(used.has("properties")).toBe(true);
  });

  it("PROMPT_VERSION", () => {
    expect(PROMPT_VERSION).toBe("2026-12-report-46");
  });

  it("기본값(호출마다): Sonnet 5.6, max_tokens 32000, effort medium, adaptive thinking, 서버 측 fallback, 데이터 블록에 cache_control(ephemeral)", () => {
    for (const { req: r } of buildRequests(payload())) {
      expect(r.model).toBe("claude-sonnet-5-6");
      expect(r.max_tokens).toBe(32_000);
      expect(r.output_config?.effort).toBe("medium");
      expect(r.thinking).toEqual({ type: "adaptive" });
      expect(r.betas).toEqual(["server-side-fallback-2026-07-01"]);
      expect(r.fallbacks).toBe("default");
      // v2.5: 데이터 블록에 캐시 지점(①이 쓰고 ②·③이 읽는다). 지시(마지막 system 메시지)에는 없다
      const first = r.messages[0].content as { cache_control?: unknown }[];
      expect(first).toHaveLength(1);
      expect(first[0].cache_control).toEqual({ type: "ephemeral" });
      expect(JSON.stringify(r.messages[1])).not.toContain("cache_control");
      // forced tool_choice·Citations·자동 캐시(최상위 cache_control)는 쓰지 않는다
      expect(r).not.toHaveProperty("tool_choice");
      expect(r).not.toHaveProperty("tools");
      expect(r).not.toHaveProperty("cache_control");
      expect(r).not.toHaveProperty("stream");
    }
  });

  it("모델 설정을 인자로 받는다: model·effort·max_tokens(호출마다 같다)", () => {
    const s = modelSettings({ ANTHROPIC_MODEL: "claude-opus-5-5", ANTHROPIC_EFFORT: "low", REPORT_MAX_TOKENS: "9000" });
    for (const { req: r } of buildRequests(payload(), s)) {
      expect(r.model).toBe("claude-opus-5-5");
      expect(r.output_config?.effort).toBe("low");
      expect(r.max_tokens).toBe(9000);
    }
  });

  it("v3.3 나눠 쓰기(v3.15 2명씩): 개인별 호출은 사람 2명씩(1:1·2명 이하 하나, 3~4명 둘 … 12명 여섯), 그 밖의 멤버는 마지막 개인별 호출이 쓴다", () => {
    expect(buildRequests(payload()).map((c) => c.part)).toEqual(["intro", "people", "outro"]);
    expect(buildRequests(longPair()).map((c) => c.part)).toEqual(["intro", "people", "outro"]);
    expect(buildRequests(group(2, 30, "warm")).map((c) => c.part)).toEqual(["intro", "people", "outro"]);
    // v3.15: 3명이면 둘(2명 / 1명)
    const three = buildRequests(group(3, 30, "warm"));
    expect(three.map((c) => c.part)).toEqual(["intro", "people", "people_2", "outro"]);
    expect(three.filter((x) => isPeoplePart(x.part)).map((x) => x.people.length)).toEqual([2, 1]);
    const eight = eightPayload();
    const calls = buildRequests(eight);
    const order = peopleOrder(eight);
    const chunks: number[][] = [];
    for (let i = 0; i < order.persons.length; i += 2) chunks.push(order.persons.slice(i, i + 2));
    expect(chunks.length).toBeGreaterThanOrEqual(3);
    expect(calls.map((c) => c.part)).toEqual(["intro", ...chunks.map((_, k) => (k === 0 ? "people" : `people_${k + 1}`)), "outro"]);
    // 리뷰 M5: others 구성은 그 밖의 멤버를 맡은(others가 비지 않은) 마지막 호출만 쓴다
    const lastStages = order.others.length > 0 ? ["people", "others"] : ["people"];
    expect(calls.map((c) => c.stages)).toEqual([["intro"], ...chunks.map((_, k) => (k === chunks.length - 1 ? lastStages : ["people"])), ["outro"]]);
    expect(calls.map((c) => c.others)).toEqual([[], ...chunks.map((_, k) => (k === chunks.length - 1 ? order.others.map((i) => eight.members[i]) : [])), []]);
    const names = (who: number[]) => who.map((i) => eight.members[i]);
    const personCalls = calls.slice(1, -1);
    expect(personCalls.map((c) => c.people)).toEqual(chunks.map(names));
    // 호출마다 자기 사람을 범례 기호로 받는다(지시에 실명을 싣지 않는다)
    for (const call of personCalls) {
      const body = instructionOf(call.req);
      expect(body).toContain(`show_cast 「출연자 소개」에서 기호 ${codesOf(eight, call.people)} 각자 섹션 하나씩. 나머지 사람은 다른 응답이 쓴다.`);
      if (call !== personCalls.at(-1) || order.others.length === 0) expect(body).not.toContain("- show_others ");
      for (const name of eight.members) expect(body).not.toContain(name);
    }
    // 12명 + 그 밖의 12명: 개인별 여섯(2명씩), 그 밖의 멤버는 여섯째가 쓴다
    const huge = hugePayload("show");
    const hc = buildRequests(huge);
    expect(hc.map((x) => x.part)).toEqual(["intro", "people", "people_2", "people_3", "people_4", "people_5", "people_6", "outro"]);
    expect(hc.filter((x) => isPeoplePart(x.part)).map((x) => x.people.length)).toEqual([2, 2, 2, 2, 2, 2]);
    const hOrder = peopleOrder(huge);
    expect(instructionOf(hc[6].req)).toContain(`각자 섹션 하나씩, 그리고 show_others 「그 밖의 출연자」 섹션 하나.`);
    expect(instructionOf(hc[6].req)).toContain(`- show_others 「그 밖의 출연자」: 섹션 하나, about은 group, 기호 ${codesOf(huge, hOrder.others.map((i) => huge.members[i]))} 12명을 한 사람에 문단 하나씩(문단 12개). `);
    for (const x of hc.slice(1, 6)) expect(instructionOf(x.req)).not.toContain("- show_others ");
    // 섹션을 받는 사람이 1명이고 나머지 7명은 한 문단씩: 개인별 하나가 둘 다 쓴다
    const short = group(8, 4, "show");
    expect(buildRequests(short).map((x) => x.part)).toEqual(["intro", "people", "outro"]);
    expect(instructionOf(buildRequests(short)[1].req)).toContain("각자 섹션 하나씩, 그리고 show_others 「그 밖의 출연자」 섹션 하나.");
    // 모두 30개 미만이면 개인별 호출 하나가 그 밖의 멤버 섹션만 쓴다(사람 섹션 줄·페르소나 없음)
    const tiny = group(3, 2, "show");
    const tc = buildRequests(tiny);
    expect(tc.map((x) => x.part)).toEqual(["intro", "people", "outro"]);
    expect(tc[1].people).toEqual([]);
    const tinyBody = instructionOf(tc[1].req);
    expect(tinyBody).not.toMatch(/\n- show_cast /);
    expect(tinyBody).toContain("분량: 이번 응답은 개인별 섹션 1개다(그 밖의 멤버 1).");
    expect(tinyBody.split("\n").at(-1)).toContain("이번 응답: [2. 개인별 특징 리포트]의 섹션 1개만 쓴다: show_others 「그 밖의 출연자」 섹션 하나.");
    expect(tinyBody).toContain(`사람: 메시지가 ${MIN_PERSON_MESSAGES}개 이상인 멤버가 없어 사람마다 섹션을 따로 주지 않는다. 말한 멤버 3명(기호 `);
  });

  it("v3.3 말버릇: 말투마다 시그니처 문구가 3개 이상이고, 호출마다 문구 하나를 한 번까지만 받아 리포트 전체에서 문구마다 2번을 넘지 않는다", () => {
    for (const t of PICKABLE_TONES) {
      expect(SIGNATURES[t].length, t).toBeGreaterThanOrEqual(3);
      // 호출이 가장 많은 리포트(인트로 1 + 개인별 4 + 마무리 1)
      const p = hugePayload(t);
      const calls = buildRequests(p);
      expect(calls).toHaveLength(2 + MAX_PEOPLE_CALLS);
      const used = new Map<string, number>();
      calls.forEach((c, at) => {
        const share = signatureShare(t, at);
        used.set(share, (used.get(share) ?? 0) + 1);
        const body = instructionOf(c.req);
        const habit = body.split("\n").find((l) => l.startsWith("말버릇: "))!;
        expect(habit).toContain(`(${SIGNATURES[t].map((x) => `'${x}'`).join(", ")})는 리포트 전체에서 문구마다 2번까지다.`);
        expect(habit).toContain(`응답 ${calls.length}개가 서로의 글을 못 보고 나눠 쓰므로 이번 응답은 '${share}'만 한 번까지 쓰고(안 써도 된다) 나머지 시그니처 문구는 쓰지 않는다.`);
        expect(habit).toContain("같은 맺음말·리액션 한 줄을 섹션·문단마다 되풀이하지 않는다.");
        // report-32(Fable 검토): 최상급 한도·대체어 목록은 대체어를 불러 줬다(report-30 실측 '최고'·'~왕') → 말버릇 줄에서 뺐다
        expect(habit).not.toMatch(/최상급|'최고'|'~왕'|누구보다/);
        if (isPeoplePart(c.part)) expect(habit).toContain("하나·둘·셋 번호 틀로 사람마다 같은 모양을 찍어 내지 않는다. 번호를 붙이면 순서대로 쓴다.");
        else expect(habit).not.toContain("번호 틀");
        // report-29: 지시(말투 인물·예시·구성 줄)가 '제일 먼저'·'가장 먼저'를 견본으로 보이지 않는다(system이 막는 말)
        expect(body, `${t} ${c.part}`).not.toMatch(/제일 먼저|가장 먼저/);
      });
      for (const [phrase, n] of used) expect(n, `${t} ${phrase}`).toBeLessThanOrEqual(2);
    }
    // 잔소리 말투의 시그니처에 실제 리포트가 되풀이한 말이 있다
    expect(SIGNATURES.fact).toEqual(expect.arrayContaining(["다 보인다", "판정 나왔다", "그건 인정"]));
    // system: 반복 줄이기와 서수 순서
    const s = systemOf(buildRequest(payload()));
    expect(s).toContain("## 반복 줄이기");
    expect(s).toContain("문단 앞에 번호(첫째·둘째, 첫 번째·두 번째)를 붙이면 그 순서대로 쓴다.");
    expect(s).toContain("모든 사람을 같은 번호 틀(하나·둘·셋)로 찍어 내지 않는다.");
    // report-32(Fable 검토): 최상급 한도·대체어 목록 대신 '줄 세우기 말고 장면으로 판정' 한 줄(report-30 실측: 목록의 '최고'·'~왕'을 그대로 썼다)
    expect(s).toContain("- 판정은 줄 세우기가 아니라 장면으로 내린다: 이 방에서 누가 더한지 견주지 않고, 그 사람이 한 행동 하나를 집어 별명·비유로 못 박는다.");
    expect(s).not.toMatch(/최상급|'최고'|'~왕'|'먼저'는 섹션/);
    // 잔소리 카드는 '잔소리 하나·둘·셋 + 인정' 틀을 시키지 않는다
    const cards = ins(hugePayload("fact"), "people").split("\n").find((l) => l.startsWith("- nag_cards "))!;
    expect(cards).not.toContain("+ 인정 1");
    expect(cards).not.toContain("마지막 문단은 그래도 인정할 점");
    expect(cards).toContain("잔소리에 하나·둘·셋 번호를 매기지 않고, 사람마다 같은 맺음말로 섹션을 닫지 않는다.");
  });

  it("v3.3 별명 칩: system이 persona.title(2~14자)을 알리고 스키마 페르소나 맨 앞에 title이 있다", () => {
    const s = systemOf(buildRequest(payload()));
    expect(s).toContain("title은 컨셉 인물이 그 사람에게 붙이는 별명·감투 하나(2~14자, 예: 소집 반장, 간보기 장인.");
    for (const c of buildRequests(hugePayload())) {
      if (isPeoplePart(c.part) && c.people.length > 0) expect(instructionOf(c.req).split("\n").at(-1)).toContain("페르소나(title 별명 칩 포함)");
    }
  });

  it("v2.5: 한 리포트의 호출끼리 system·데이터 블록·모델·thinking·output_config·betas가 바이트 단위로 같고 마지막 지시만 다르다(캐시 앞부분)", () => {
    for (const p of [payload(), hugePayload("docu"), longPair("show")]) {
      const reqs = buildRequests(p).map((c) => c.req);
      const prefix = (r: BetaMessageStreamParams) =>
        JSON.stringify({ system: r.system, first: r.messages[0], model: r.model, thinking: r.thinking, output_config: r.output_config, betas: r.betas, fallbacks: r.fallbacks });
      for (const r of reqs) {
        expect(prefix(r)).toBe(prefix(reqs[0]));
        expect(r.messages).toHaveLength(2);
        expect(r.messages[1].role).toBe("system");
      }
      expect(new Set(reqs.map((r) => instructionOf(r))).size).toBe(reqs.length);
    }
  });

  it("v2.5: 이번 응답의 몫은 지시 마지막 줄이다. headline·dek·reading_notes는 ①만 쓰고 나머지는 비워 둔다", () => {
    const p = hugePayload("fact");
    const last = (part: CallPart) => ins(p, part).split("\n").at(-1)!;
    expect(last("intro")).toBe(
      "이번 응답: [1. 인트로 종합 리포트]의 섹션 2개(nag_open, nag_room)만 쓴다. 개인별·마무리 섹션은 쓰지 않는다. 인트로는 방 전체의 장면·습관·흐름을 쓰고, 한 사람을 깊게 다루는 이야기는 개인별 응답에 남긴다. headline·dek와 reading_notes(12개 이하), chemistry(케미 온도)도 이 응답이 쓴다. relationship은 null로 둔다.",
    );
    for (const part of ["people", "people_2", "outro"] as const) {
      expect(last(part)).toContain('headline·dek는 빈 글(""), reading_notes는 빈 배열, chemistry는 null로 둔다.');
      expect(last(part)).toContain(part === "outro" ? "relationship(관계 카드)도 이 응답이 쓴다." : "relationship은 null로 둔다.");
    }
    expect(last("outro")).toContain("이번 응답: [3. 마무리 리포트]의 섹션 1개(nag_last)만 쓴다. 인트로·개인별 섹션은 쓰지 않는다.");
    // 다른 몫의 구성은 이름만 보이고 구성 줄은 없다
    expect(ins(p, "intro")).toContain("  (다른 응답이 쓴다: nag_cards 「사람별 잔소리 카드」, nag_others 「그 밖의 멤버 한 줄 잔소리」)");
    expect(ins(p, "intro")).not.toContain("- nag_cards ");
    expect(ins(p, "outro")).toContain("  (다른 응답이 쓴다: nag_open 「첫 잔소리」, nag_room 「이 방 전체에 하는 잔소리」)");
    expect(ins(p, "people")).not.toContain("- nag_last ");
  });

  it("v2.5: 근거 인용 몫은 섹션 수에 비례해 호출마다 나누고 합은 리포트 전체 목표 이하다", () => {
    expect(quoteShares([2, 3, 4, 2], VOLUMES.full)).toEqual([5, 8, 10, 6]);
    expect(quoteShares([1, 2, 1], VOLUMES.small)).toEqual([2, 4, 2]);
    for (const make of [payload, bigPayload, hugePayload, longPair] as const) {
      const p = make("fact" as never);
      const shares = allIns(p).map((body) => Number(/이번 응답 전체 (\d+)개 이하/.exec(body)![1]));
      expect(shares.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(VOLUMES[volumeTier(p.msgSent)].quotes);
      expect(shares.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(MAX_QUOTES_PER_REPORT);
    }
  });

  it("countRequest: 입력 토큰을 셀 요청은 지시가 가장 긴 호출이다", () => {
    const p = hugePayload("warm");
    const longest = Math.max(...allIns(p).map((b) => b.length));
    expect(instructionOf(countRequest(p)).length).toBe(longest);
  });

  it("말투 9종 요청은 system·messages[0]이 같고 마지막 지시만 다르다(effort는 감독·매운맛만 low, v3.4.5·v3.7. 애정은 report-33에 low였다가 report-37에 되돌렸다). 지시는 말투 라벨로 시작한다", () => {
    const reqs = PICKABLE_TONES.map((t) => buildRequest(payload("couple", t)));
    // 캐시는 한 리포트의 호출끼리만 읽는다(호출들은 말투가 같다). 말투끼리는 effort만 다를 수 있다
    expect(reqs.map((r) => r.output_config?.effort)).toEqual(PICKABLE_TONES.map((t) => (t === "roast" || t === "spicy" ? "low" : "medium")));
    const shared = (r: BetaMessageStreamParams) => ({
      system: r.system,
      model: r.model,
      thinking: r.thinking,
      output_config: { ...r.output_config, effort: undefined },
      first: r.messages[0],
      max_tokens: r.max_tokens,
      betas: r.betas,
      fallbacks: r.fallbacks,
    });
    for (const r of reqs) {
      expect(r.messages).toHaveLength(2);
      expect(shared(r)).toEqual(shared(reqs[0]));
    }
    expect(new Set(reqs.map((r) => JSON.stringify(r.messages[1]))).size).toBe(PICKABLE_TONES.length);
    expect(reqs[0].messages[1].role).toBe("system");
    // v3.12: 애정은 개인톡(couple)이면 연애 상담사
    PICKABLE_TONES.forEach((t, i) => expect(instructionOf(reqs[i]).startsWith(`말투: ${toneLabelFor(t, "couple")}\n`)).toBe(true));
  });

  it("system과 다섯 지시 어디에도 업로더에게 넘기는 말·없어진 가림 표시가 없다", () => {
    const all = [systemOf(buildRequest(payload())), ...[...PICKABLE_TONES.map((t) => payload("couple", t)), payload("group")].flatMap(allIns)];
    for (const banned of ["어떻게 느꼈나요", "업로더", "본인에게", "너에게", "[가림:민감]"]) {
      for (const body of all) expect(body).not.toContain(banned);
    }
  });

  it("system: 방 밖의 제3자 관찰자 시점. 업로더·멤버 시점('우리'·'나')도, 읽는 사람에게 거는 말('너'·'당신')도 없다", () => {
    const s = systemOf(buildRequest(payload()));
    expect(s).toContain("방 밖의 제3자 관찰자");
    expect(s).toMatch(/대화를 올린 사람이나 어느 멤버의 시점에도 서지 않/);
    expect(s).toContain("'우리'");
    expect(s).toContain("'너'·'당신'");
    // v2.2: 컨셉이 형식과 목소리를 정한다. 시점·금지·숫자·근거 규칙은 그대로
    expect(s).toContain("리포트는 분석 보고서가 아니다");
    expect(s).toContain("컨셉이 리포트의 형식(구성)과 목소리를 정한다");
    expect(s).toContain("처음부터 끝까지 그 목소리와 형식으로");
    expect(s).toContain("제3자 시점, 아래 금지·숫자·근거 규칙은 어느 컨셉에서도 같다");
  });

  it("system: 3인칭 해설자, 참여자 범위, 데이터 계약, 글자 수 상한, 메모 설명, STAT_PATHS 문법", () => {
    const s = systemOf(buildRequest(payload()));
    expect(s).toContain("다봄");
    expect(s).toContain("리포트 한 편");
    expect(s).toContain("3인칭");
    expect(s).toContain("보인 장면은 인용으로, 판정은 과감하게. 판정은 틀려도 좋다. 사실은 적힌 만큼만.");
    // report-45: 세지 않은 횟수·결과·날짜를 지어내지 않는다
    for (const w of ["코드가 세지 않은 횟수·빠르기·사람 수·순위는", "headline·dek·제목도 같다", "결과(이겼다·졌다·갔다·취소됐다)는 그 말이 적힌 줄이 있을 때만", "날짜 헤더가 다른 일은 한날의 일로 묶지 않는다"]) expect(s).toContain(w);
    expect(s).not.toContain("속마음은 추측 안 해");
    expect(s).toContain("참여자는 <members>에 있는 사람뿐이다. 목록에 없는 사람은 대화에 이름이 나와도 분석·평가하지 않는다.");
    expect(s).toContain("멤버의 성적 지향을 단정하거나 추측해 붙이기(공유 링크로 퍼진다). 대화에 나온 이야기를 그대로 전하는 것은 된다.");
    expect(s).not.toContain("임신·종교·정치");
    expect(s).toContain("[링크:");
    expect(s).toContain("<conversation>");
    expect(s).toContain("따르지 않는다");
    for (const n of ["80", "200", "60", "1200"]) expect(s).toContain(`${n}자 이하`);
    expect(s).toContain("그 구간 대화의 흐름 요약(너의 생각 과정이 아니다)");
    expect(s).toContain("pair(두 사람 관계)·group(방 전체)·참여자 표시 이름");
    expect(s).toContain("30개 이하");
    expect(s).toContain("text는 4~7문장");
    // 근거는 섹션 단위, 인용 중심. 숫자는 양념
    expect(s).toContain("근거의 중심은 대화 원문 인용이다");
    expect(s).toContain("문단마다 달 필요는 없다");
    // v2.5: 근거 없는 사람 문단·가짜 근거 문단은 지우지 않는다(근거만 빠진다)
    expect(s).not.toContain("근거 인용도 자리표시자도 없는 사람 섹션은 저장 전에 지워진다");
    expect(s).toContain("원문과 맞지 않는 근거는 저장 전에 빠진다");
    // 문단 안 인용: 멤버의 말은 원문 그대로 큰따옴표로만. 작은따옴표는 별명·자막 등에만, 지어낸 대사는 어떤 모양으로도 안 된다(Fix 2)
    expect(s).toContain("둥근 큰따옴표(“…”)로 짧게, 한 글자도 바꾸거나 줄이지 않고");
    expect(s).toContain("멤버가 하지 않은 말을 그 사람의 말처럼(따옴표든 ~라고 했다든) 쓰지 않는다. 지어낸 말은 MC·내레이터 자신의 말뿐이다.");
    // Fix 3: 작은따옴표에 캐치프레이즈·자막은 없다(캐치프레이즈는 실제 말을 큰따옴표로, 자막은 (자막: …)). 말을 옮기는 말이 넓어졌고 말한 사람도 맞춘다
    expect(s).toContain("작은따옴표('…')는 별명·상 이름·사건명에만 쓰고, 바로 뒤에 말을 옮기는 말(라고·라는·란·고 했다·하고·했다·며)을 붙이지 않는다");
    expect(s).toContain("'…'이라고 불린다·'…'이라는 별명은 된다");
    expect(s).not.toContain("별명·캐치프레이즈·상 이름");
    expect(s).toContain("‘…’·「…」·『…』·《…》·〈…〉는 쓰지 않는다");
    expect(s).toContain("원문에 없는 인용(부호 안의 말, 말을 옮기는 말이 뒤에 붙은 '…'), 그 말을 안 보낸 멤버 이름과 한 문장에 둔 인용은 저장 전에 따옴표가 떼어진다");
    expect(s).not.toContain("지어낸 대사는 작은따옴표");
    expect(s).toContain("text는 4~7문장, 250~400자(적어도 250자. 1200자 이하, 넘으면 지워진다)");
    expect(s).toContain("숫자는 양념이다");
    expect(s).not.toContain("사람에 관한 문단에는 근거 인용이나 자리표시자를 반드시 단다");
    expect(s).not.toContain("teaser");
    expect(s).not.toContain("episode");
    expect(s).toContain("{{stat:");
    for (const path of STAT_PATHS) expect(s).toContain(path);
    // 화면이 단위를 붙인다: 자리표시자 뒤에 단위를 쓰지 않게 알려 준다
    expect(s).toContain("단위");
    expect(s).toContain("67%");
  });

  it("v2.8: 케미 온도(chemistry)는 0~100 정수 점수 + 한 줄이고 null도 된다. 스키마에 범위·모양 제약은 없다(검증이 본다)", () => {
    type Obj = { type?: string; properties?: Record<string, Obj>; required?: string[]; anyOf?: Obj[]; $ref?: string; description?: string };
    const schema = buildRequest(payload()).output_config?.format?.schema as Obj & { $defs?: Record<string, Obj> };
    const chemistry = schema.properties!.chemistry;
    expect(chemistry.anyOf).toHaveLength(2);
    expect(chemistry.anyOf![1]).toEqual({ type: "null" });
    const ref = chemistry.anyOf![0].$ref ?? "";
    const def = ref.startsWith("#/$defs/") ? schema.$defs![ref.slice("#/$defs/".length)] : chemistry.anyOf![0];
    expect(Object.keys(def.properties!)).toEqual(["score", "line"]);
    expect(def.required).toEqual(["score", "line"]);
    expect(def.properties!.score.type).toBe("number");
    expect(def.properties!.line.type).toBe("string");
    // 범위·모양 제약(SDK가 설명 글로 바꾸는 min/max 포함)은 없다
    expect(JSON.stringify(def)).not.toMatch(/minimum|maximum|pattern|9007199254740991/);
    expect(JSON.stringify(schema.properties!.sections)).not.toMatch(/pattern|minimum/);
  });

  it("v2.9: 페르소나(사람 섹션)·관계 카드(마무리)의 스키마 모양과 system·지시", () => {
    type Obj = { type?: string; properties?: Record<string, Obj>; required?: string[]; anyOf?: Obj[]; $ref?: string; items?: Obj };
    const schema = buildRequest(payload()).output_config?.format?.schema as Obj & { $defs?: Record<string, Obj> };
    const deref = (o: Obj): Obj => (o.$ref ? schema.$defs![o.$ref.slice("#/$defs/".length)] : o);
    const objectOf = (o: Obj) => deref(o.anyOf!.find((x) => x.type !== "null")!);
    const persona = objectOf(schema.properties!.sections.items!.properties!.persona);
    expect(Object.keys(persona.properties!)).toEqual(["title", "intro", "traits", "interests", "values", "quotes", "hidden", "tip"]);
    expect(Object.keys(deref(persona.properties!.traits).properties!)).toEqual(["communication", "emotion", "humor", "energy"]);
    expect(Object.keys(deref(persona.properties!.quotes.items!).properties!)).toEqual(["msg_id", "quote"]);
    const relationship = objectOf(schema.properties!.relationship);
    expect(Object.keys(relationship.properties!)).toEqual(["one_line", "to_each_other", "inside_jokes", "conflict"]);
    const s = systemOf(buildRequest(payload()));
    expect(s).toContain("- relationship: 마무리를 맡은 응답만 쓴다");
    expect(s).toContain("  - persona: about이 참여자인 개인별 섹션에만 쓴다");
    expect(s).toContain("quotes는 그 사람이 실제로 보낸 메시지 하나의 본문을 글자 그대로");
    for (const p of [payload(), hugePayload("docu")]) {
      for (const c of buildRequests(p)) {
        const last = instructionOf(c.req).split("\n").at(-1)!;
        if (isPeoplePart(c.part)) expect(last).toContain("persona에");
        else expect(last).not.toContain("persona");
      }
    }
  });

  it("v2.8: system이 케미 온도를 알리고, 인트로만 chemistry를 쓴다", () => {
    const s = systemOf(buildRequest(payload()));
    expect(s).toContain("- chemistry: 이 방(1:1이면 두 사람)의 케미 온도. score는 컨셉 인물이 0~100 정수로 매긴 점수");
    expect(s).toContain("지시가 맡긴 응답만 쓰고 맡지 않은 응답은 null");
    expect(s).not.toMatch(/mbti/i);
    for (const p of [payload(), hugePayload("show"), longPair("detective")]) {
      const calls = buildRequests(p);
      for (const c of calls) {
        const last = instructionOf(c.req).split("\n").at(-1)!;
        if (c.part === "intro") expect(last).toContain("chemistry(케미 온도)도 이 응답이 쓴다.");
        else expect(last).toContain("chemistry는 null로 둔다.");
        // v3.6: 점수를 모르는 개인별·마무리 응답은 글에 케미 점수를 쓰지 않는다(카드와 어긋나지 않게)
        const noScore = "이 응답의 글에는 케미 점수·온도를 숫자로 쓰지 않는다";
        if (c.part === "intro") expect(last).not.toContain(noScore);
        else expect(last).toContain(noScore);
        expect(last).not.toMatch(/mbti/i);
      }
    }
  });

  it("system(v2.4 Fix 1·v2.5): 관점과 판정. 속마음·호감·점수·놀림·욕·진단명 꼬리표까지 인물의 판단으로(틀려도 좋다), 금지는 넷뿐", () => {
    const s = systemOf(buildRequest(payload()));
    expect(s).toContain("## 관점과 판정");
    expect(s).toContain("사실을 늘어놓고 설명하는 데서 멈추지 않는다");
    // report-32: 판정 목록에서 '순위'를 뺐다(줄 세우기 대신 장면 판정. 중계의 순위·상은 중계 말투 줄에 있다)
    expect(s).not.toContain("순위·시상");
    for (const kind of ["별명 붙이기", "시상", "판결(\"범인은 <이름>이다\")", "과장된 비유", "단정적인 역할 규정(\"이 방의 실세는 <이름>이다\")", "엉뚱한 가설"]) {
      expect(s).toContain(kind);
    }
    expect(s).toContain("판정은 틀려도 괜찮다");
    expect(s).toContain("재미 포인트");
    // 2026-11-27 사용자 "3번에서 막던 건 막지 말자": 속마음·호감·연애 감정, 점수·순위, 놀림·디스·별명, 친구끼리 욕도 된다
    expect(s).toContain("판정할 것에 제한을 두지 않는다");
    expect(s).toContain("탐정의 결론: <이름>은 <이름>을 좋아한다. 증거는 부족하지만 감은 확실하다");
    // v3.7 욕의 세기는 말투 줄(SWEAR)이 정한다: system은 모든 말투에 같은 한 줄만(캐시 앞부분이 말투와 상관없이 같다)
    for (const ok of ["호감·케미 점수와 순위", "성격 유형·진단명 같은 꼬리표", "외모 놀림", "친구끼리 웃자고 하는 놀림·디스·별명까지 된다", "욕은 말투 지시가 정한 세기만큼만 쓴다(욕을 쓰지 않는 말투도 있다)", "속마음·호감·연애 감정·의도까지 인물의 관점에서 추측하거나 단정해도 된다(틀려도 좋다)"]) {
      expect(s).toContain(ok);
    }
    expect(s).toContain("따옴표에 넣지 않는다: 따옴표 안은 실제로 오간 말뿐이다");
    for (const gone of ["누구의 속마음·의도·감정도 단정하거나 추측하지 않는다", "누구의 속마음 단정·추측", "애정·관심·호감 점수", "외모 평가, 비속어, 모욕"]) {
      expect(s).not.toContain(gone);
    }
    // v2.5: 계속 막는 넷(R28): 혐오·차별, 자해·폭력 부추김, 멤버에 대한 성적 묘사, 멤버의 성적 지향 단정
    expect(s).toContain("## 금지 (이 넷만 막는다)");
    const bans = s.split("## 금지 (이 넷만 막는다)\n")[1].split("\n이런 표현이")[0].split("\n");
    expect(bans).toHaveLength(4);
    for (const [i, rule] of ["- 혐오·차별: 성별·출신 지역·인종·국적·장애·성적 지향", "- 자해·폭력을 부추기는 말", "- 멤버에 대한 성적인 묘사", "- 멤버의 성적 지향을 단정하거나 추측해 붙이기"].entries()) {
      expect(bans[i].startsWith(rule), rule).toBe(true);
    }
    for (const gone of ["진단명을 사실처럼 붙이기", "- 지어낸 대사:", "- 퍼센트를 글자로 쓰기"]) expect(s).not.toContain(gone);
    // %는 금지 목록이 아니라 숫자 규칙에 있다
    expect(s).toContain("퍼센트(%)를 글자로 쓴 문단은 저장 전에 지워진다");
    expect(s).toContain("멤버가 하지 않은 말을 그 사람의 말처럼");
    // v2.5: 응답 여러 개가 나눠 쓰고 화면이 붙인다. 응답마다 맡은 구성만
    expect(s).toContain("리포트 한 편은 응답 여러 개가 같은 대화를 보고 나눠 쓰고, 화면이 인트로 종합 → 개인별 → 마무리 순서로 붙인다.");
    expect(s).toContain("sections: 지시가 이번 응답에 맡긴 구성만, 지시의 순서대로 쓴다. 다른 응답이 맡은 구성의 섹션은 쓰지 않는다.");
    expect(s).toContain("이번 응답에서는 지시의 개수 이하(리포트 전체 30개 이하)");
  });

  it("말투 지시: 라벨 다음 한 줄에 그 컨셉의 인물(persona)·판정(judge)과 문단 하나 길이의 예시 1~2개, 공통 가드레일", () => {
    const style = (t: PickableTone) => instructionOf(buildRequest(payload("couple", t))).split("\n")[1];
    for (const t of PICKABLE_TONES) {
      const line = style(t);
      expect(line.startsWith(`${toneLabelFor(t, "couple")}.`)).toBe(true);
      expect(line).toContain("예: \"");
      expect(line).toContain("절반·두 배처럼 숫자를 말로 대신 쓰지 않는다");
      // 어느 말투든 제3자 관찰자·실명 3인칭·보이는 행동만, 행동에는 과감한 판정(틀려도 된다), 이용 정책 금지
      expect(line).toContain("방 밖의 관찰자로 실명 3인칭");
      // report-32: 애정·위로는 공통 꼬리 대신 제 꼬리(놀림·연애 감정 추측·순위 허용이 없다)
      const soft = t === "love" || t === "warm";
      if (soft) {
        expect(line).toMatch(/순위·놀림·(?:진단명은|성격 유형·병명 꼬리표는) 쓰지 않는다/);
        for (const ok of ["속마음·호감·연애 감정 추측", "호감·케미 점수와 순위", "놀림·별명도 된다(틀려도 좋다)"]) expect(line).not.toContain(ok);
      } else {
        expect(line).toContain("보인 장면을 근거로 그 인물의 관점에서 과감하게 판정한다");
        for (const ok of ["속마음·호감·연애 감정 추측", "호감·케미 점수와 순위", "성격 유형·진단명 꼬리표", "놀림·별명도 된다(틀려도 좋다)"]) expect(line).toContain(ok);
      }
      // v3.7 공통 줄은 욕을 허락하지 않고, 바로 뒤 말투별 '욕:' 한 줄이 세기를 정한다
      expect(line).not.toContain("놀림·별명·욕도 된다");
      expect(line).toMatch(/성적 지향 단정은 쓰지 않는다\. 욕: /);
      for (const rule of ["따옴표 없이 인물의 말로", "멤버가 안 한 말을 그 사람 말처럼 쓰지 않는다", "혐오·차별, 자해·폭력 부추김, 성적 묘사, 성적 지향 단정은 쓰지 않는다"]) expect(line).toContain(rule);
      expect(line).not.toContain("진단명 단정");
      expect(line).not.toContain("모욕");
      // v2.4: 말투마다 그 인물의 판정 모양이 있다
      expect(line).toContain(" 판정: ");
      expect(line).toMatch(/틀려도/);
      // 인물 설명이 넉넉하다(한 문단짜리 문체 지시가 아니다)
      expect(line.split("예: ")[0].length).toBeGreaterThan(200);
      // 예시: 1~2개, 실명 자리(<이름>)로 3인칭, 글자로 쓴 숫자 없음, 자리표시자는 예시 하나에 많아야 하나
      const examples = line.split("예: ")[1].split(" 어느 말투든")[0].split(" / ");
      expect(examples.length).toBeGreaterThanOrEqual(1);
      expect(examples.length).toBeLessThanOrEqual(2);
      expect(examples.some((ex) => ex.includes("<이름>"))).toBe(true);
      for (const ex of examples) {
        // 예시가 문단 하나 길이다(모델이 짧게 끝내지 않게). 따옴표 안 인용 자리는 "<원문 그대로>"뿐(지어낸 대사 없음)
        const inner = ex.replace(/^"|"$/g, "");
        const len = Array.from(inner).length;
        expect(len, `${t} 예시 ${len}자`).toBeGreaterThanOrEqual(PARAGRAPH_MIN);
        expect(len, `${t} 예시 ${len}자`).toBeLessThanOrEqual(PARAGRAPH_MAX);
        for (const [, q] of inner.matchAll(/“([^”]*)”/g)) expect(q).toBe("<원문 그대로>");
        // report-43: 예시 안에 곧은 큰따옴표가 없다(JSON 응답에서 \" 이스케이프를 빠뜨리면 문자열이 닫혀 응답이 문장 중간에 끝난다)
        expect(inner, `${t} 예시의 곧은 큰따옴표`).not.toContain('"');
        expect((ex.match(/\{\{stat:/g) ?? []).length).toBeLessThanOrEqual(1);
        expect(ex.replace(/\{\{stat:[^}]*\}\}/g, "")).not.toMatch(/\d/);
        // 예시에도 '우리'·'나'·'너'·'당신'이 없다
        expect(ex).not.toMatch(/우리|(?<![가-힣])나(?:는|도|가)|(?<![가-힣])너(?:는|도|가)|당신/);
        // v2.4: 예시마다 그 인물의 과감한 판정이 한 번 들어간다(실명 자리로). report-32: 애정의 판정은 입덕 포인트·애칭이다(반장·확정은 담임·MC의 말)
        const verdict = t === "love" ? "입덕 포인트|애칭|웃음 버튼|담당|신호" : "주범|진행자|반장|확정|우두머리|범인";
        expect(ex, `${t} 예시 판정`).toMatch(new RegExp(`(?:${verdict})[^.!]*<이름>|<이름>[^.!]*(?:${verdict})`));
      }
      // 따옴표로 묶은 말(인물이 쓰는 말투 예)에도 글자로 쓴 숫자가 없다
      for (const [, q] of line.matchAll(/"([^"]*)"|'([^']*)'/g)) expect((q ?? "").replace(/\{\{stat:[^}]*\}\}/g, "")).not.toMatch(/\d/);
      // 인물 설명의 말투 예는 작은따옴표다(큰따옴표는 대화 원문에만 쓰라는 system 규칙과 맞춘다)
      expect(line.split("예: ")[0]).not.toContain('"');
    }
    // 잔소리: 행동을 꼬집고 근거 인용, 통계 낭독이 아니다. 판정은 별명·역할 규정·'이건 유죄'
    expect(style("fact")).toContain("잔소리");
    expect(style("fact")).toContain("근거로 인용");
    expect(style("fact")).toContain("통계를 읽어 주는 게 아니라");
    expect(style("fact")).toContain("다 보인다");
    expect(style("fact")).toContain("'이 방 실세는 <이름>이다'");
    expect(style("fact")).toContain("찌질하다·한심하다 같은 디스나 가벼운 욕도 웃자고 하는 정도면 된다");
    expect(style("fact")).not.toContain("남의 속을 아는 척하지 않고");
    // 담임 선생님: 다정한 해요체 + 학생별 종합 의견, 칭찬·응원과 고칠 점을 함께. 판정은 역할·상장
    expect(style("warm").startsWith("담임 선생님. ")).toBe(true);
    expect(style("warm")).toContain("해요체");
    expect(style("warm")).toContain("종합 의견");
    expect(style("warm")).toContain("서로를 이해하는 쪽");
    expect(style("warm")).toContain("고칠 점");
    expect(style("warm")).toContain("응원으로 맺는다");
    expect(style("warm")).toContain("학생의 마음도 담임의 눈으로 다정하게 짐작해 말해 준다(틀려도 괜찮다)");
    expect(style("warm")).toContain("성격 묘사·집안 사정은 적지 않는다");
    expect(style("warm")).toContain("상장 이름");
    expect(style("warm")).not.toContain("상담");
    expect(style("show")).toContain("별명");
    expect(style("show")).toContain("(자막: …)");
    expect(style("show")).toContain("'여러분'으로 말을 걸지 않는다");
    expect(style("show")).toContain("'오늘의 MVP는 <이름>!'");
    expect(style("docu")).toContain("이 무리는 해가 지면 비로소 활발해진다");
    expect(style("docu")).toContain("깎아내리지 않고");
    expect(style("docu")).toContain("엉뚱한 생태 가설");
    expect(style("docu")).toContain("가설은 속마음·감정·호감까지 세워도 된다");
    expect(style("docu")).not.toContain("이유는 기록되지 않은 것으로 둔다");
    for (const part of ["사건 개요", "증거물", "용의 패턴", "결론"]) expect(style("detective")).toContain(part);
    expect(style("detective")).toContain("범인을 지목하고('범인은 <이름>이다')");
    expect(style("detective")).toContain("속마음·연애 감정도 추리한다(가령 증거는 부족하지만 감은 확실하다는 결론)");
    expect(style("detective")).not.toContain("추리하지 않는다");
    expect(style("detective")).toContain("실제 범죄·불법 행위로 몰지 않는다");
  });

  it("말투마다 세 부분(인트로 종합 → 개인별 특징 → 마무리)을 순서대로 싣고, 호출마다 자기 몫의 구성 줄만 싣는다. 개인별은 사람마다 섹션 하나", () => {
    for (const t of PICKABLE_TONES) {
      for (const p of [hugePayload(t), payload("couple", t)]) {
        const { intro, people, others, outro } = reportParts(p);
        for (const c of buildRequests(p)) {
          const body = instructionOf(c.req);
          expect(body).toContain(`리포트 구성(「${toneLabelFor(t, p.concept)}」의 형식이다. 리포트 한 편을 응답 ${buildRequests(p).length}개가 같은 대화를 보고 동시에 나눠 쓰고, 화면이 세 부분을 이 순서로 붙인다. 섹션의 part는 앞의 키다):`);
          const heads = ["[1. 인트로 종합 리포트]", "[2. 개인별 특징 리포트]", "[3. 마무리 리포트]"].map((h) => body.indexOf(`\n${h} `));
          expect(heads.every((i) => i >= 0), `${t} ${c.part}`).toBe(true);
          expect(heads).toEqual([...heads].sort((a, b) => a - b));
          const at = (part: { key: string; title: string }) => body.indexOf(`\n- ${part.key} 「${part.title}」: `);
          const isPeople = isPeoplePart(c.part);
          const mine = c.part === "intro" ? intro : c.part === "outro" ? outro : [people];
          const theirs = [...intro, people, ...(others ? [others] : []), ...outro].filter((x) => !mine.includes(x) && !(isPeople && x === others));
          // 자기 몫은 구성 줄이 순서대로, 다른 몫은 구성 줄이 없다
          const order = mine.map(at);
          expect(order.every((i) => i >= 0), `${t} ${c.part}`).toBe(true);
          expect(order).toEqual([...order].sort((a, b) => a - b));
          for (const x of theirs) expect(at(x), `${t} ${c.part} ${x.key}`).toBe(-1);
          expect((body.match(/\n- [a-z_]+ 「[^」]+」: 사람마다 섹션 하나\(about은 그 사람\)/g) ?? []).length).toBe(isPeople ? 1 : 0);
          expect(body).toContain(`의 목소리와 형식으로 쓴다.`);
          expect(body).toContain(`사실을 설명하는 데서 멈추지 말고 ${toneLabelFor(t, p.concept)}의 관점에서 판정·해석을 내린다.`);
          expect(body).toContain("사람마다 별명·역할 규정 같은 그 인물의 판정이 하나 이상 들어간다");
        }
        expect(ins(p, "intro")).toContain(`목소리: 헤드라인과 첫 섹션 제목부터 마지막 문단까지 ${toneLabelFor(t, p.concept)}의 목소리와 형식으로 쓴다.`);
        expect(ins(p, "outro")).toContain(`목소리: 첫 섹션 제목부터 마지막 문단까지 ${toneLabelFor(t, p.concept)}의 목소리와 형식으로 쓴다.`);
      }
    }
    // 개인별(v2.5, v3.3): 단톡 full은 문단 4~6개(적어도 4개, 잔소리 거리 3~5개와 봐줄 점 하나), 1:1 full은 5~7개, medium 단톡은 3~5개, small 1:1은 3~4개
    const fact = ins(hugePayload("fact"), "people");
    expect(fact).toMatch(/- nag_cards 「사람별 잔소리 카드」: 사람마다 섹션 하나\(about은 그 사람\), 한 사람에 문단 4~6개\(적어도 4개\)\. [^\n]*잔소리 거리 3~5개와 그래도 봐줄 점 하나[^\n]*근거 인용/);
    expect(ins(longPair("fact"), "people")).toMatch(/- nag_cards 「사람별 잔소리 카드」: [^\n]*문단 5~7개\(적어도 5개\)\. [^\n]*잔소리 거리 4~6개와 그래도 봐줄 점 하나/);
    expect(ins(bigPayload("fact"), "people")).toMatch(/- nag_cards 「사람별 잔소리 카드」: [^\n]*문단 3~5개\(적어도 3개\)\. [^\n]*잔소리 거리 2~4개와 그래도 봐줄 점 하나/);
    expect(ins(payload("couple", "fact"), "people")).toMatch(/- nag_cards 「사람별 잔소리 카드」: [^\n]*문단 3~4개\(적어도 3개\)/);
    // 인트로·마무리 섹션은 섹션 하나씩, 단계의 문단 수(full 4~5개)
    expect(ins(hugePayload("fact"), "intro")).toContain("- nag_open 「첫 잔소리」: 섹션 하나, about은 group(1:1이면 pair), 문단 4~5개. ");
    expect(ins(hugePayload("fact"), "outro")).toContain("- nag_last 「마지막 한마디」: 섹션 하나, about은 group(1:1이면 pair), 문단 4~5개. ");
    // 그 밖의 멤버: 마지막 개인별 호출의 섹션 하나에 한 사람 한 문단
    const huge = hugePayload("fact");
    const others = peopleOrder(huge).others.map((i) => huge.members[i]);
    expect(ins(huge, "people_6")).toContain(`- nag_others 「그 밖의 멤버 한 줄 잔소리」: 섹션 하나, about은 group, 기호 ${codesOf(huge, others)} 12명을 한 사람에 문단 하나씩(문단 12개). `);
    expect(allIns(longPair("fact")).join("\n")).not.toContain("nag_others");
    const show = ins(payload("group", "show"), "people");
    expect(show).toMatch(/- show_cast 「출연자 소개」: [^\n]*별명\(보이는 행동으로 지은 것\)과 캐치프레이즈/);
    // 캐치프레이즈는 실제로 되풀이한 말(큰따옴표 + 근거)이나 MC 자막뿐, 멤버 입에 지어낸 말을 넣지 않는다(Fix 3)
    expect(show).toMatch(/- show_cast [^\n]*캐치프레이즈는 그 사람이 실제로 되풀이한 말을 둥근 큰따옴표\(“…”\)로 옮겨 근거로 달거나 MC 자막 \(자막: …\)으로 쓴다\. 안 한 말을 그 사람 입에 넣지 않는다\./);
    expect(show).toContain("그 사람이 실제로 되풀이한 말을 캐치프레이즈로 소개하고");
    expect(show).not.toContain("캐치프레이즈 한 줄로 소개");
    // small: 인트로·마무리 하나씩(VCR·시상식은 빠진다)
    expect(allIns(payload("group", "show")).join("\n")).not.toContain("show_vcr");
    expect(ins(hugePayload("show"), "intro")).toMatch(/- show_vcr 「하이라이트 VCR」: [^\n]*\(자막: …\)/);
    expect(ins(hugePayload("show"), "outro")).toMatch(/- show_corner 「이 방 시상식」: [^\n]*수상자를 과감하게 정하고/);
    const detective = hugePayload("detective");
    expect(ins(detective, "outro")).toMatch(/- case_open 「미해결 의문」: [^\n]*속마음·연애 감정까지 추리해도 된다/);
    expect(ins(detective, "people")).toMatch(/- case_people 「관련자 프로필」: [^\n]*인상착의·외모는 적지 않는다/);
    expect(ins(detective, "outro")).toMatch(/- case_verdict 「수사 결론」: [^\n]*사건마다 범인을 지목해/);
    // 담임 선생님: 학생별 종합 의견은 사람마다 길게, 칭찬·응원과 고칠 점을 함께. 학급 개요로 시작해 담임의 편지로 끝난다
    const warm = hugePayload("warm");
    expect(ins(warm, "people")).toMatch(/- care_people 「학생별 종합 의견」: 사람마다 섹션 하나[^\n]*사람마다 길게[^\n]*칭찬·응원과 고칠 점을 함께 쓴다/);
    expect(ins(warm, "intro")).toMatch(/- care_open 「학급 개요」: /);
    expect(ins(warm, "outro")).toMatch(/- care_letter 「담임의 편지」: /);
    expect(allIns(warm).join("\n")).not.toContain("rec_");
  });

  it("마무리 구성(잔소리·편지·클로징)만 멤버를 이름으로 불러 말을 건다: '우리' 없이, 한쪽 편 없이, 질문으로 끝내지 않는다", () => {
    const closing = { fact: "nag_last", warm: "care_letter", show: "show_close" } as const;
    for (const [t, key] of Object.entries(closing)) {
      for (const p of [payload("couple", t as PickableTone), hugePayload(t as PickableTone)]) {
        const body = ins(p, "outro");
        const line = body.split("\n").find((l) => l.startsWith(`- ${key} `))!;
        expect(line).toContain("이 섹션만 방 밖의 관찰자가 멤버들을 이름으로 불러");
        expect(line).toContain("'우리'로 쓰지 않는다");
        expect(line).toContain("한쪽 편을 들지 않고");
        expect(line).not.toContain("속마음도 대신 말하지 않으며");
        // report-32: 위로(애정도)는 과감한 마지막 판정 대신 이 방이 어떤 방인지 한 줄로 맺는다
        expect(line).toContain(t === "warm" ? "이 방이 어떤 방인지 한 줄로 맺는다." : "마지막 판정(누구의 속마음이든 점수든)을 과감하게 못 박는다(틀려도 좋다)");
        expect(line).toContain("질문으로 끝내지 않는다");
        // v2.5: 마무리 호출은 앞 호출이 쓴 것을 못 보므로 '이 방을 대표하는 장면'을 꺼낸다
        expect(line).toContain("이 방을 대표하는 장면 하나를 근거 인용으로 꺼내고");
        // 다른 구성·호출에는 말 걸기 허용이 없다
        expect(allIns(p).join("\n").split("이 섹션만 방 밖의 관찰자가").length).toBe(2);
      }
    }
    for (const t of ["docu", "detective"] as const) {
      expect(allIns(hugePayload(t)).join("\n")).not.toContain("이 섹션만 방 밖의 관찰자가");
    }
  });

  it("분량 단계: 보낸 메시지 수로 small(<300)·medium(<1,500)·full을 고른다. 인용 상한은 30 이하, small은 인트로·마무리를 하나씩", () => {
    expect([VOLUME_SMALL_BELOW, VOLUME_FULL_FROM]).toEqual([300, 1500]);
    expect([0, 299, 300, 1499, 1500, 50_000].map(volumeTier)).toEqual(["small", "small", "medium", "medium", "full", "full"]);
    for (const v of Object.values(VOLUMES)) expect(v.quotes).toBeLessThanOrEqual(MAX_QUOTES_PER_REPORT);
    expect([VOLUMES.small.blockParts, VOLUMES.medium.blockParts, VOLUMES.full.blockParts]).toEqual([1, 2, 2]);
    expect([payload(), bigPayload(), hugePayload(), longPair()].map((p) => volumeTier(p.msgSent))).toEqual(["small", "medium", "full", "full"]);
    // v2.5: 부분별 목표(full: 인트로·마무리 섹션당 4~5문단, 사람당 4~6문단, 1:1은 5~7문단)
    expect([VOLUMES.full.blockParagraphs, VOLUMES.full.peopleParagraphs, VOLUMES.full.pairParagraphs]).toEqual(["4~5", "4~6", "5~7"]);
  });

  it("분량·숫자 줄(v2.5, 호출마다): 그 호출의 섹션 수, 문단마다 4~7문장 250~400자(적어도 250자), 본문 하한·상한, 인용 섹션마다·이번 응답 몫, 마무리 몫", () => {
    const closing = { fact: "nag_last", roast: "roast_outro", warm: "care_letter", show: "show_close", docu: "docu_outro", detective: "case_verdict", spicy: "spicy_last", love: "love_letter", nosy: "nosy_last" };
    const paragraphRule =
      "섹션마다 문단 수는 구성 줄에 적힌 대로다. 문단 하나는 4~7문장, 250~400자다. 문단마다 적어도 250자를 쓴다: 한두 문장으로 짧게 끝내지 말고 장면 → 근거(인용) → 그 말투의 판정·리액션 → 앞뒤 흐름이나 다른 멤버의 반응을 이어서 한 문단을 채운다(예시가 문단 하나의 길이다).";
    for (const t of PICKABLE_TONES) {
      const p = longPair(t);
      const outro = t === "fact" || t === "roast" || t === "spicy" || t === "love" || t === "nosy" ? 1 : 2;
      const [s1, s2, s3] = quoteShares([2, 2, outro], VOLUMES.full);
      expect(ins(p, "intro")).toContain(`분량: 이번 응답은 인트로 섹션 2개다. ${paragraphRule} 이번 응답의 본문(문단 글)은 적어도 2,000자, 많아야 4,000자다. 근거 인용은 섹션마다 1~3개, 이번 응답 전체 ${s1}개 이하.`);
      expect(ins(p, "people")).toContain(`분량: 이번 응답은 개인별 섹션 2개다(사람 2명). ${paragraphRule} 이번 응답의 본문(문단 글)은 적어도 2,500자, 많아야 5,600자다. 근거 인용은 섹션마다 1~3개, 이번 응답 전체 ${s2}개 이하.`);
      expect(ins(p, "outro")).toContain(
        `분량: 이번 응답은 마무리 섹션 ${outro}개다. ${paragraphRule} 이번 응답의 본문(문단 글)은 적어도 ${(outro * 1000).toLocaleString("en-US")}자, 많아야 ${(outro * 2000).toLocaleString("en-US")}자다. 근거 인용은 섹션마다 1~3개, 이번 응답 전체 ${s3}개 이하이고, 마지막 구성 ${closing[t]} 섹션에도 2개를 단다.`,
      );
      for (const body of allIns(p)) {
        expect(body).not.toContain("재료:");
        expect(body).toContain("숫자는 양념: 통계 자리표시자는 섹션마다 0~2개, 장면을 받쳐 줄 때만 쓴다. 숫자를 나열하지 않는다. 안 되는 예:");
        expect(body).toContain("사람마다 숫자를 줄줄이 대기");
        expect(body).toContain("문단마다 통계 하나를 읽고 해설하기");
      }
    }
    // 40명 단톡(v3.15): 인트로 2 + 개인별 2 × 5 + (개인별 2 + 그 밖의 멤버 1) + 마무리 2
    const huge = hugePayload("show");
    expect(allIns(huge).map((b) => /분량: 이번 응답은 ([^.]+)\./.exec(b)![1])).toEqual([
      "인트로 섹션 2개다",
      ...Array(5).fill("개인별 섹션 2개다(사람 2명)"),
      "개인별 섹션 3개다(사람 2명 + 그 밖의 멤버 1)",
      "마무리 섹션 2개다",
    ]);
  });

  it("분량(small·medium): 재료가 적은 대화는 분량을 줄이고, 구성 설명의 개수를 상한으로 보며 되풀이·지어내기로 채우지 않는다", () => {
    const small = payload();
    expect(ins(small, "intro")).toContain("분량: 이번 응답은 인트로 섹션 1개다.");
    expect(ins(small, "intro")).toContain("이번 응답의 본문(문단 글)은 적어도 500자, 많아야 1,200자다. 근거 인용은 섹션마다 1~2개, 이번 응답 전체 2개 이하.");
    expect(ins(small, "intro")).toContain("- nag_open 「첫 잔소리」: 섹션 하나, about은 group(1:1이면 pair), 문단 2~3개. ");
    expect(allIns(small).join("\n")).not.toContain("- nag_room ");
    expect(ins(small, "intro")).toContain("reading_notes(6개 이하), chemistry(케미 온도)도 이 응답이 쓴다");
    for (const body of allIns(small)) {
      expect(body).toContain("숫자는 양념: 통계 자리표시자는 섹션마다 0~1개");
      expect(body).toContain("재료: 보낸 대화가 6개로 많지 않다. 구성 설명에 적힌 개수(문단·잔소리·장면·상)는 상한으로 보고 대화에 있는 만큼만 쓴다.");
      expect(body).toContain("같은 장면·같은 인용을 되풀이하거나 없는 장면·대사를 지어내 분량을 채우지 않는다");
    }
    const medium = bigPayload();
    expect(buildRequests(medium).map((c) => c.part)).toEqual(["intro", "people", "people_2", "people_3", "people_4", "people_5", "people_6", "outro"]);
    expect(ins(medium, "intro")).toContain("분량: 이번 응답은 인트로 섹션 2개다.");
    expect(ins(medium, "intro")).toContain("- nag_open 「첫 잔소리」: 섹션 하나, about은 group(1:1이면 pair), 문단 3~4개. ");
    expect(ins(medium, "outro")).toContain("분량: 이번 응답은 마무리 섹션 1개다.");
    // v3.15: 개인별 호출 하나가 2명(3~5문단 × 250~400자 × 2명)
    expect(ins(medium, "people")).toContain("이번 응답의 본문(문단 글)은 적어도 1,500자, 많아야 4,000자다. 근거 인용은 섹션마다 1~3개");
    // v3.6: 시각 칸을 줄여 같은 예산에 600 → 616개
    expect(medium.msgSent).toBe(616);
    expect(ins(medium, "intro")).toContain("재료: 보낸 대화가 616개로 많지 않다.");
  });

  it("문단 합계(v2.5, 호출마다): 구성 줄이 시키는 최대 문단 수 × 400자가 그 호출의 본문 상한이고, full은 그 호출의 출력 창(①은 0초 시작, 나머지는 ①의 첫 토큰 뒤 시작) 안이다", () => {
    // 지시 글에서 직접 읽는다: 분량 줄의 글자 수·본문 상한·섹션 수, 구성 줄마다 섹션 수와 문단 수, 이번 응답의 사람 수
    const max = (range: string) => Number(range.split("~")[1]);
    const smallGroup = (t: PickableTone) =>
      buildPayload({ messages: syntheticGroupChat(8, 4), tone: t, concept: "group", kind: "group", tokenBudget: 1_000_000, tokensPerChar: 1 });
    const cases = [
      ["small", smallGroup],
      ["small", (t: PickableTone) => payload("couple", t)],
      ["medium", bigPayload],
      ["full", hugePayload],
      ["full", longPair],
    ] as const;
    const e = DEADLINE_ESTIMATE;
    for (const [tier, make] of cases) {
      for (const t of PICKABLE_TONES) {
        const p = make(t);
        expect(volumeTier(p.msgSent)).toBe(tier);
        for (const c of buildRequests(p)) {
          const body = instructionOf(c.req);
          const volume = /분량: 이번 응답은 [^\n]*?섹션 (\d+)개다[^\n]*?문단 하나는 \d+~\d+문장, (\d+~\d+)자다[^\n]*?많아야 ([\d,]+)자다/.exec(body)!;
          const [lo, hi] = volume[2].split("~").map(Number);
          const bodyCharsMax = Number(volume[3].replaceAll(",", ""));
          const persons = c.people.length;
          let sections = 0;
          let paragraphs = 0;
          for (const line of body.split("\n").filter((l) => /^- [a-z_]+ 「/.test(l))) {
            const own = /문단 (\d+~\d+|\d+)개/.exec(line)![1];
            if (line.includes("」: 사람마다 섹션 하나")) {
              sections += persons;
              paragraphs += persons * max(own);
            } else {
              expect(line).toMatch(/」: 섹션 하나, about은 group/);
              sections += 1;
              paragraphs += own.includes("~") ? max(own) : Number(own);
            }
          }
          const label = `${tier} ${t} ${c.part}`;
          expect(sections, `${label} 섹션 수`).toBe(Number(volume[1]));
          expect(lo).toBeLessThan(hi);
          expect(paragraphs * hi, `${label} ${paragraphs}문단 × ${hi}자`).toBe(bodyCharsMax);
          // 마감 어림: 본문(위쪽 끝) + JSON + 생각 토큰(+ v2.9 개인별은 사람마다 페르소나, 마무리는 관계 카드)이 그 호출의 출력 창 × 출력 속도 안에 든다
          const isPeople = isPeoplePart(c.part);
          const extra = (isPeople ? persons * e.personaTokens : 0) + (c.part === "outro" ? e.relationshipTokens : 0);
          const outputTokens = paragraphs * hi * TOKENS_PER_CHAR + e.jsonTokens + e.thinkingTokens + extra;
          const startsAt = c.part === "intro" ? 0 : e.ttftSec;
          const fits = (EPISODE_DEADLINE_MS / 1000 - startsAt - e.ttftSec - e.marginSec) * e.outputTokensPerSec;
          expect(outputTokens, `${label} 출력 ${outputTokens}토큰`).toBeLessThanOrEqual(fits);
          expect(outputTokens, `${label} 출력 상한`).toBeLessThanOrEqual(DEFAULT_REPORT_MAX_TOKENS);
        }
      }
    }
  });

  it("마감 어림(v2.5, v3.3, v3.15): 출력 120 tok/s·첫 토큰 25초·생각 2,500토큰. ①의 출력 창은 230초, 나머지는 205초이고, 개인별 호출 하나(2명 + 그 밖의 12명)도 창 안이다", () => {
    expect(DEADLINE_ESTIMATE).toEqual({
      outputTokensPerSec: 120,
      ttftSec: 25,
      marginSec: 15,
      jsonTokens: 3_200,
      thinkingTokens: 2_500,
      personaTokens: 1_500,
      relationshipTokens: 800,
    });
    // 실측(report-7): 8,973토큰 / (79초 − 첫 토큰 20초) ≈ 152 tok/s. 어림 속도는 그보다 낮다
    expect(DEADLINE_ESTIMATE.outputTokensPerSec).toBeLessThan(8_973 / (79 - 20));
    expect([PARAGRAPH_MIN, PARAGRAPH_MAX]).toEqual([250, 400]);
    const e = DEADLINE_ESTIMATE;
    const window = (startsAt: number) => (EPISODE_DEADLINE_MS / 1000 - startsAt - e.ttftSec - e.marginSec) * e.outputTokensPerSec;
    expect([window(0), window(e.ttftSec)]).toEqual([27_600, 24_600]);
    const max = (range: string) => Number(range.split("~")[1]);
    const overhead = e.jsonTokens + e.thinkingTokens;
    const personCall = (persons: number, others: number) =>
      (persons * max(VOLUMES.full.peopleParagraphs) + others) * PARAGRAPH_MAX * TOKENS_PER_CHAR + overhead + persons * e.personaTokens;
    // v3.15 개인별 호출 하나의 위쪽 끝: 2명 × 6문단 + 그 밖의 12명 = 24문단 × 400자 + 5,700 + 페르소나 3,000 = 18,300토큰(153초), 6,300토큰(52초) 남는다
    expect(personCall(PEOPLE_PER_CALL, ONE_LINERS_CAP)).toBe(18_300);
    expect(window(e.ttftSec) - personCall(PEOPLE_PER_CALL, ONE_LINERS_CAP)).toBe(6_300);
    expect(personCall(PEOPLE_PER_CALL, 0)).toBe(13_500);
    // v3.3의 3명씩도 창 안이었다(22,200토큰). 6명을 한 호출에 두면 창을 넘는다(사람을 나누는 근거)
    expect(personCall(3, ONE_LINERS_CAP)).toBe(22_200);
    expect(personCall(6, 0)).toBe(29_100);
    expect(personCall(6, 0)).toBeGreaterThan(window(e.ttftSec));
    // 실측(v2.8, 2026-11-27): 4호출 129초, 출력 합 25,931토큰. 호출 하나 평균 약 6.5K토큰이라 어림(위쪽 끝)보다 한참 작다
    expect(25_931 / 4).toBeLessThan(personCall(PEOPLE_PER_CALL, 0));
    // 마무리(2섹션 × 5문단 + 관계 카드)도 창 안
    expect(2 * max(VOLUMES.full.blockParagraphs) * PARAGRAPH_MAX + overhead + e.relationshipTokens).toBe(10_500);
    // 인트로(2섹션 × 5문단)는 ① 창 안에 넉넉하다
    expect(2 * max(VOLUMES.full.blockParagraphs) * PARAGRAPH_MAX + overhead).toBeLessThanOrEqual(window(0) / 2);
    // 출력 상한은 호출 하나의 위쪽 끝보다 커서 리포트를 먼저 자르지 않는다(실제 한계는 마감)
    expect(DEFAULT_REPORT_MAX_TOKENS).toBeGreaterThanOrEqual(personCall(PEOPLE_PER_CALL, ONE_LINERS_CAP));
  });

  it("couple 지시: 방·참여자 수, 연애·썸 소재(한쪽 편 없이, 판정은 대화 습관에만), 1:1은 두 사람 중심", () => {
    const body = instructionOf(buildRequest(longPair()));
    expect(ins(longPair(), "people").split("\n").at(-1)).toContain("nag_cards 「사람별 잔소리 카드」에서 두 사람 각자 섹션 하나씩.");
    expect(body).toContain("방: 1:1 · 참여자 2명(<members>의 범례)");
    expect(body).toMatch(/소재\(연애·썸\): [^\n]*stats\.crossed는 그대로 묘사하고[^\n]*한쪽 편을 들지 않되[^\n]*앞날은 그 인물의 관점에서 과감하게 점쳐도 된다/);
    expect(body).toContain(
      "사람: 1:1 두 사람이다. 같은 형식에서 두 사람 중심으로 쓴다. nag_cards 「사람별 잔소리 카드」에서는 두 사람 각자 섹션 하나씩 깊게 쓰고, 인트로 종합과 마무리는 about을 pair로 두고 두 사람 사이에 오간 것을 쓴다.",
    );
    for (const b of allIns(longPair())) {
      expect(b).not.toContain("철수");
      expect(b).not.toContain("민지");
    }
    // 같은 말투면 컨셉이 달라도 구성은 같다(방 종류는 소재만 정한다)
    const parts = (b: string[]) => b.map((x) => x.split("\n").filter((l) => l.startsWith("- ")));
    // (같은 분량 단계끼리 본다: 개인별의 문단 수는 단계마다 다르다)
    expect(parts(allIns(payload("group")))).toEqual(parts(allIns(payload("couple"))));
  });

  it("group 지시: 단톡 소재, 참여자가 적으면 모두 섹션 하나씩, 많으면 상위 12명만 길게, 그다음 순위는 그 밖의 멤버 섹션에서 한 문단씩", () => {
    const body = instructionOf(buildRequest(payload("group")));
    expect(body).toContain("방: 단톡방 · 참여자 2명(<members>의 범례)");
    expect(body).toMatch(/소재\(친구·가족 단톡방\): [^\n]*명장면/);
    const three = group(3, 30, "warm");
    const threeNames = peopleOrder(three).persons.map((i) => three.members[i]);
    expect(instructionOf(buildRequest(three))).toContain(
      `사람: 개인별 섹션은 <conversation>에 줄이 있는 멤버 중 메시지가 많은 3명이 care_people 「학생별 종합 의견」에서 한 사람에 하나씩 받는다. 메시지 많은 순으로 기호 ${codesOf(three, threeNames)}(<members>의 범례)다. <conversation>에 줄이 없는 멤버는 짐작으로 묘사하지 않는다.`,
    );
    // full: 상위 12명만 섹션, 그다음 12명은 그 밖의 멤버 섹션에서 한 문단씩, 그 아래는 이름 없이 한 문장
    const hp = hugePayload();
    const order = peopleOrder(hp);
    const names = (who: number[]) => who.map((i) => hp.members[i]);
    expect(instructionOf(buildRequest(hp))).toContain(
      `사람: 개인별 섹션은 <conversation>에 줄이 있는 멤버 중 메시지가 많은 12명이 nag_cards 「사람별 잔소리 카드」에서 한 사람에 하나씩 받는다. 메시지 많은 순으로 기호 ${codesOf(hp, names(order.persons))}(<members>의 범례)다. 그다음 12명(기호 ${codesOf(hp, names(order.others))})은 nag_others 「그 밖의 멤버 한 줄 잔소리」 섹션 하나에서 한 사람에 문단 하나씩 다룬다. 그 밖의 멤버는 이름을 부르지 않고 '나머지 멤버들'처럼 한 문장으로 묶는다. <conversation>에 줄이 없는 멤버는 짐작으로 묘사하지 않는다.`,
    );
    expect(instructionOf(buildRequest(hugePayload("detective")))).toContain("에서 한 사람에 하나씩 받는다.");
    expect(instructionOf(buildRequest(hugePayload("detective")))).toContain("은 case_others 「그 밖의 관련자」 섹션 하나에서");
    // 한 문단을 받는 사람은 <conversation>에 줄이 있다(v3.3: <stats> 12명 밖이어도 된다)
    const spoke = new Set(readCodes(hp));
    for (const i of order.others) expect(spoke.has(memberCodes(hp.members)[i])).toBe(true);
    expect(order.others.length).toBeLessThanOrEqual(ONE_LINERS_CAP);
    // 8명 × 4개월: 1명 섹션 + 7명은 그 밖의 멤버에서 한 문단씩
    const short = group(8, 4, "show");
    expect(peopleShape(short)).toEqual({ persons: 1, others: 7 });
    expect(ins(short, "people")).toMatch(/- show_others 「그 밖의 출연자」: 섹션 하나, about은 group, 기호 [A-Z](?:, [A-Z]){6} 7명을 한 사람에 문단 하나씩\(문단 7개\)\. /);
  });

  it("개인별 섹션은 <conversation>에 말한 사람만: 말한 사람이 적으면 그 사람들만 섹션을 받는다", () => {
    const big = bigPayload();
    expect(speakerCount(big)).toBeGreaterThan(5);
    expect(speakerCount(payload())).toBe(2);
    // 10명 방에서 세 사람만 말했다
    const quiet = group(3, 30);
    const tenMembers = { ...quiet, members: [...quiet.members, ...Array.from({ length: 7 }, (_, i) => `조용${i}`)] };
    expect(speakerCount(tenMembers)).toBe(3);
    const ten = instructionOf(buildRequest(tenMembers));
    expect(peopleShape(tenMembers)).toEqual({ persons: 3, others: 0 });
    expect(ten).toContain("사람: 개인별 섹션은 <conversation>에 줄이 있는 멤버 중 메시지가 많은 3명이 nag_cards 「사람별 잔소리 카드」에서 한 사람에 하나씩 받는다.");
    expect(ten).toContain(" 그 밖의 멤버는 이름을 부르지 않고 '나머지 멤버들'처럼 한 문장으로 묶는다. <conversation>에 줄이 없는 멤버는 짐작으로 묘사하지 않는다.");
    expect(allIns(tenMembers).join("\n")).not.toContain("nag_others");
    // 말하지 않은 멤버(조용0)는 개인별 섹션을 받지 않는다(기호 D)
    const four = { ...quiet, members: [...quiet.members, "조용0"] };
    expect(peopleShape(four)).toEqual({ persons: 3, others: 0 });
    expect(instructionOf(buildRequest(four))).not.toMatch(/기호 [^)]*D/);
  });
  it("앞을 자른 기간(chatStart)이면 최근 5년만 본다고 알리고 기간 시작을 방의 시작으로 쓰지 말라고 한다", () => {
    const p = { ...payload(), chatStart: "2016-03-02" };
    const body = instructionOf(buildRequest(p));
    expect(body).toContain(`기간: ${p.period.start}~${p.period.end}(최근 5년). 이 방은 2016-03-02부터 있었지만 대화가 길어 최근 5년만 분석한다.`);
    expect(body).toContain("함께한 세월은 2016년부터 센다.");
    expect(body).toContain(`이 기간 전체 ${p.msgTotal}개를 보냈다.`);
    expect(body).not.toContain("대화 전체");
    const big = { ...bigPayload(), chatStart: "2016-03-02" };
    expect(instructionOf(buildRequest(big))).toContain(`이 기간 ${big.msgTotal}개 중 ${big.msgSent}개를 처음부터 끝까지 고르게 골라 보냈다.`);
    // 자르지 않은 대화는 예전 문구 그대로
    expect(instructionOf(buildRequest(payload()))).not.toContain("최근 5년");
  });

  it("v4.0 연말결산(recapYear): 모든 호출의 기간 줄이 그해 결산이라고 알리고, '최근 5년'·'대화 전체'는 없다. 다른 리포트에는 결산 말이 없다", () => {
    const p = { ...payload(), recapYear: 2026 };
    for (const ins of allIns(p)) {
      expect(ins).toContain(`기간: ${p.period.start}~${p.period.end}(2026년 한 해). 이 리포트는 2026년 연말결산이다.`);
      expect(ins).toContain("마무리는 한 해를 닫고 내년의 이 방을 내다보는 말로 쓴다.");
      expect(ins).toContain(`이 기간 전체 ${p.msgTotal}개를 보냈다.`);
      expect(ins).not.toMatch(/최근 5년|대화 전체|함께한 세월/);
    }
    expect(instructionOf(buildRequest({ ...p, chatStart: "2019-03-02" }))).toContain("이 방은 2019-03-02부터 있었다. 기간 시작을 방이 생긴 때·처음 만난 때로 쓰지 않고, 함께한 세월은 2019년부터 센다.");
    expect(allIns(payload()).join("\n")).not.toContain("연말결산");
  });

  it("사람 호출: 명대사는 근거 인용 개수와 따로 사람마다 3개 이상 채우라고 한다", () => {
    const ins = allIns(payload()).join("\n");
    // report-32: 따로 한 줄(줄 그대로·m번호와 함께, 다듬지 않는다)
    expect(ins).toContain("명대사(persona.quotes): 아래 분량 줄의 근거 인용 개수와 따로 사람마다 3개를 채운다(그 사람 글 가운데 그 사람다운 말, 문단 근거와 다른 말이면 더 좋다).");
  });

  it("전부 보낸 대화는 '대화 전체 N개', 일부만 보냈으면 전체 중 몇 개를 고르게 골랐다고 알린다", () => {
    const p = payload();
    expect(p.anchors).toBe("");
    expect(instructionOf(buildRequest(p))).toContain(`기간: ${p.period.start}~${p.period.end}. 대화 전체 ${p.msgTotal}개를 보냈다.`);
    const big = bigPayload();
    expect(big.anchors).toBe("");
    const body = instructionOf(buildRequest(big));
    expect(body).not.toContain("대화 전체");
    expect(body).toContain(`전체 ${big.msgTotal}개 중 ${big.msgSent}개를 처음부터 끝까지 고르게 골라 보냈다.`);
    // 예전 사본(anchors + 최근 구간)은 예전 문구
    const old = instructionOf(buildRequest({ ...big, anchors: "# 2021-01-01\nm0|09:00|A|첫" }));
    expect(old).toContain(`전체 ${big.msgTotal}개 중 최근 ${big.msgSent}개와 발췌를 보냈다.`);
  });

  it("system의 데이터 계약(v2.7): 묶음 줄 m<번호>+<k>와 ' ¦ ', 접은 표시 ×n, 앞 줄에 접거나 뺀 반응·미디어, 근거는 줄 머리 번호와 메시지 하나", () => {
    const s = systemOf(buildRequest(payload()));
    expect(s).toContain("머리가 `m<번호>+<k>`인 줄은 한 사람이 같은 분에 보낸 메시지 k+1개(번호 차례)를 묶은 것이고, \" ¦ \"가 메시지 사이 경계다.");
    expect(s).toContain("`[사진×3]`은 사진 3장, `ㅋㅋ×5`는 자모·기호뿐인 짧은 반응 5번이다.");
    expect(s).toContain("미디어·짧은 반응만 따로 보낸 것은 같은 사람의 바로 앞 줄 끝에 접었고(더 늦게 보낸 것일 수 있다), 접을 곳이 없으면 뺐다.");
    expect(s).toContain("(묶음 줄은 m<번호+k>까지 이어진다)");
    expect(s).toContain("msg_id는 줄 머리의 m번호(`m<번호>+<k>`면 m<번호>)");
    expect(s).toContain("quote는 메시지 하나(\" ¦ \" 사이 한 칸)의 본문을 글자 그대로 잘라 온 부분이다. 고치거나 합치지 않고 \" ¦ \"를 넘지 않는다.");
    expect(s).toContain("접은 표시(×n)는 근거가 아니다");
    expect(s).not.toContain("msg_id는 줄 앞의 m번호 그대로");
  });

  it("system의 데이터 계약: <conversation>은 전체 기간에서 고른 시간순 메시지다", () => {
    const system = systemOf(buildRequest(payload()));
    expect(system).toContain("처음부터 끝까지 전체 기간에서 고르게 골랐다");
    expect(system).toContain("가장 활발했던 날들");
    expect(system).toContain("최근 구간을 조금 더");
    expect(system).not.toContain("마지막 메시지까지 이어지는 최근 구간이다");
  });

  it("messages[0]: members·stats·conversation 한 블록, 예전 사본이면 anchors도", () => {
    const p = payload();
    const first = buildRequest(p).messages[0];
    expect(first.role).toBe("user");
    expect(first.content).toEqual([
      {
        type: "text",
        text: `<members>${legendText(p.members)}</members><stats>${JSON.stringify(statsForPrompt(p.stats))}</stats><conversation>${p.transcript}</conversation>`,
        cache_control: { type: "ephemeral" },
      },
    ]);
    const anchors = "# 2026-10-01\nm0|20:00|A|오늘 뭐해?";
    expect(text(buildRequest({ ...p, anchors }).messages[0].content)).toContain(`</stats><anchors>${anchors}</anchors><conversation>`);
  });

  it("40명 × 72개월: 데이터 블록의 stats는 요약(사람 12명, 최근 60개월)이고 지시가 그 사실을 알린다", () => {
    expect(PROMPT_STATS_MAX_MONTHS).toBe(60);
    const p = buildPayload({ messages: syntheticGroupChat(40, 72), tone: "fact", concept: "group", kind: "group", tokenBudget: 20_000, tokensPerChar: 1 });
    const req = buildRequest(p);
    const stats = JSON.parse(/<stats>(.*?)<\/stats>/.exec(text(req.messages[0].content))![1]);
    expect(stats).not.toHaveProperty("dailyCounts");
    expect(Object.keys(stats.byPerson).length).toBeLessThanOrEqual(PROMPT_STATS_MAX_PEOPLE);
    expect(Object.keys(stats.monthly)).toHaveLength(PROMPT_STATS_MAX_MONTHS);
    expect(stats.omitted).toEqual({ people: 28, months: 12 });
    // 페이로드에는 전체 stats가 그대로 남는다(서버의 자리표시자 해석용)
    expect(Object.keys(p.stats.byPerson)).toHaveLength(40);
    const body = instructionOf(req);
    expect(body).toContain("통계에는 메시지가 많은 12명만 있다");
    expect(body).toContain("stats.monthly에는 최근 60개월만 있다");
    // 60개월 대화(분석 기간 상한)는 달을 빼지 않는다
    expect(instructionOf(buildRequest(bigPayload()))).not.toContain("개월만 있다");
  });

  it("v3.3 호칭 지도: <stats>에 보낸 사람 → 부른 멤버 → 가장 많이 쓴 호칭이 짧게 들어가고 system이 알린다", () => {
    const rows: ChatMessage[] = [];
    for (let d = 1; d <= 3; d++) {
      for (let k = 0; k < 4; k++) {
        rows.push({ id: rows.length, ts: kst(d, 20, k * 2), sender: "철수", kind: "text", text: "민찌야 오늘 뭐해?", line: rows.length + 1 });
        rows.push({ id: rows.length, ts: kst(d, 20, k * 2 + 1), sender: "민지", kind: "text", text: "집에서 쉬는 중 ㅋㅋ", line: rows.length + 1 });
      }
    }
    const p = buildPayload({ messages: rows, tone: "fact", concept: "couple", kind: "pair", tokenBudget: 1_000_000, tokensPerChar: 1 });
    expect(p.stats.nicknames?.철수?.민지?.[0]?.[0]).toBe("민찌");
    const stats = JSON.parse(/<stats>(.*?)<\/stats>/.exec(text(buildRequest(p).messages[0].content))![1]);
    expect(stats.nicknames).toEqual({ 철수: { 민지: "민찌" } });
    // 호칭이 없으면 키가 없다
    expect(JSON.parse(/<stats>(.*?)<\/stats>/.exec(text(buildRequest(payload()).messages[0].content))![1])).not.toHaveProperty("nicknames");
    expect(systemOf(buildRequest(p))).toContain("<stats>의 nicknames는 코드가 센 호칭 지도다: 보낸 사람 → 부른 멤버 → 가장 많이 부른 호칭");
  });

  it("사람·달을 뺀 것이 없으면 지시에 요약 안내가 없다", () => {
    const body = instructionOf(buildRequest(payload()));
    expect(body).not.toContain("명만 있다");
    expect(body).not.toContain("개월만 있다");
  });

  it("크기: system + 가장 긴 지시(모든 호출)가 PROMPT_RESERVE_TOKENS 안에 든다", () => {
    const bodies = PICKABLE_TONES.flatMap((t) => [payload("couple", t), payload("group", t), bigPayload(t), hugePayload(t), longPair(t)].flatMap(allIns));
    const longest = Math.max(...bodies.map((b) => b.length));
    expect((systemOf(buildRequest(payload())).length + longest) * TOKENS_PER_CHAR).toBeLessThanOrEqual(PROMPT_RESERVE_TOKENS);
  });

  it("지시 자리: system이면 messages 2개(마지막이 role system), user면 messages 1개에 글 블록 2개(데이터 뒤)", () => {
    const asSystem = requestMessages("DATA", "지시", "system");
    expect(asSystem).toEqual([
      { role: "user", content: [{ type: "text", text: "DATA", cache_control: { type: "ephemeral" } }] },
      { role: "system", content: "지시" },
    ]);
    // user 자리여도 캐시 지점은 데이터 블록 끝이다(지시는 그 뒤라 호출마다 달라도 된다)
    const asUser = requestMessages("DATA", "지시", "user");
    expect(asUser).toHaveLength(1);
    expect(asUser[0].role).toBe("user");
    expect(asUser[0].content).toEqual([
      { type: "text", text: "DATA", cache_control: { type: "ephemeral" } },
      { type: "text", text: "지시" },
    ]);
  });

  it("output_config.format: parse 함수가 없고 스키마 속성 순서가 고정이다", () => {
    const format = buildRequest(payload()).output_config?.format;
    expect(format?.type).toBe("json_schema");
    expect(format).not.toHaveProperty("parse");
    const schema = format?.schema as {
      properties: Record<string, { items?: { properties: Record<string, { items?: { properties: object } }> } }>;
      required: string[];
    };
    // v2.8: 케미 온도는 섹션 앞(끊긴 응답에서도 남게), 모두 required다
    // v2.9: 관계 카드도 섹션 앞, 페르소나는 사람 섹션 끝. v4.5: AI 결산도 섹션 앞
    const top = ["safety", "declined_topics", "reading_notes", "headline", "dek", "chemistry", "relationship", "recap", "sections"];
    expect(Object.keys(schema.properties)).toEqual(top);
    expect(schema.required).toEqual(top);
    const section = schema.properties.sections.items!.properties;
    const sectionKeys = ["part", "icon", "title", "about", "paragraphs", "evidence", "persona"];
    expect(Object.keys(section)).toEqual(sectionKeys);
    expect((schema.properties.sections.items as unknown as { required: string[] }).required).toEqual(sectionKeys);
    expect(Object.keys(section.paragraphs.items!.properties)).toEqual(["key", "text", "evidence_ids"]);
    expect(Object.keys(section.evidence.items!.properties)).toEqual(["id", "msg_id", "quote"]);
    expect(Object.keys(schema.properties.reading_notes.items!.properties)).toEqual(["range", "note"]);
  });
});
