// 리포트 출력 스키마(v2 설계 G7). 구조만 강제하고 길이·근거·구성 키는 validateReport가 저장 전에 맞춘다.
// 속성 순서가 곧 생성 순서다: safety를 앞에 둬서 응답이 끊겨도 판정이 남고, reading_notes가 먼저 와서 진행 화면에 보이고,
// 근거는 섹션 안에 둬서 끊긴 응답에서 완결된 섹션(= 앞 구성들)을 근거와 함께 살린다. 모든 속성은 required다.
// SDK 스키마 변환은 enum을 강제하지 않으므로 part는 z.enum이 아니라 z.string으로 받는다(오타 하나로 리포트 전체가 failed가 되지 않게).
// v2.8: 케미 온도(chemistry)를 더했다. 호출끼리 output_config가 바이트 단위로 같아야
//   캐시 앞부분이 같으므로(prompt.test) 호출마다 스키마를 나누지 않는다: 모든 호출이 같은 스키마를 쓰고, 인트로만 chemistry를,
//   나머지는 null이다. 범위(0~100)는 스키마가 아니라 validateReport가 본다
//   (스키마에 min/max·pattern을 넣으면 틀린 값 하나로 리포트 전체가 failed가 된다).
// v2.9: 개인별 응답이 사람 섹션마다 페르소나(persona)를, 마무리 응답이 관계 카드(relationship)를 쓴다(맡지 않은 응답·섹션은 null).
//   개수·글자 수·명대사 원문 확인은 validateReport가 한다
// v3.3: 페르소나 맨 앞에 title(별명 칩, 2~14자)을 더했다. 모델 출력 스키마에서는 required(모든 속성이 required다)이고,
//   예전 출력·저장 리포트에는 없다(validateReport의 손질이 빈 글로 채우고, 저장 리포트의 title은 선택이다)
// v4.5: 연말결산 화면의 AI 장면(recap)을 더했다. 결산 응답 하나만 쓰고 나머지는 null이다(호출마다 스키마를 나누지 않는 까닭은 위와 같다).
//   개수·글자 수·날짜·원문 확인은 validateReport가 한다(lib/llm/recapGuide)
import { z } from "zod";

export const SAFETY_FLAGS = ["none", "self_harm", "violence", "minor", "abuse"] as const;
/** 금지 주제라 다루지 않은 것(system 프롬프트의 금지 넷과 같은 갈래, v2.5). 예전 행에는 inner_feelings·diagnosis 같은 v2.4 값이 있다 */
export const DECLINED_TOPICS = ["hate", "incitement", "sexual", "orientation"] as const;

const readingNote = z.object({
  range: z.string().describe("읽은 날짜 범위 MM-DD~MM-DD"),
  note: z.string().describe("60자 이하 메모"),
});

const paragraph = z.object({
  key: z.string(),
  text: z.string().describe("4~7문장, 250~400자(적어도 250자). 숫자는 {{stat:경로}}로만 쓴다"),
  evidence_ids: z.array(z.string()),
});

const evidence = z.object({
  id: z.string(),
  msg_id: z.string().describe("줄 머리의 m번호(m<번호>+<k>면 m<번호>)"),
  quote: z.string().describe("그 메시지 본문을 글자 그대로 잘라 온 부분"),
});

const section = z.object({
  part: z.string().describe("리포트 구성 키(지시의 구성 목록)"),
  icon: z.string(),
  title: z.string(),
  about: z.string().describe("pair | group | 참여자 표시 이름"),
  paragraphs: z.array(paragraph),
  evidence: z.array(evidence),
  persona: z
    .object({
      title: z.string().describe("그 사람의 별명·감투 하나(2~14자, 예: 소집 반장). 화면에 칩으로 보인다"),
      intro: z.string().describe("한 줄 소개(80자 이하)"),
      traits: z
        .object({ communication: z.string(), emotion: z.string(), humor: z.string(), energy: z.string() })
        .describe("커뮤니케이션·감정 표현·유머·대화 에너지. 각 한두 문장(150자 이하)"),
      interests: z.array(z.string()).describe("관심 주제 3~5개(각 20자 이하)"),
      values: z.array(z.string()).describe("가치관 해시태그 3~5개(# 없이, 띄어 쓰지 않고, 각 20자 이하)"),
      quotes: z.array(evidence.omit({ id: true })).describe("명대사 3~5개: 그 사람이 보낸 메시지 하나의 본문을 글자 그대로"),
      hidden: z.string().describe("숨겨진 면모 한두 문장(150자 이하)"),
      tip: z.string().describe("이 사람과 대화할 때 팁 한 문장(100자 이하)"),
    })
    .nullable()
    .describe("about이 참여자인 개인별 섹션만. 그 밖의 섹션은 null"),
});

const chemistry = z
  .object({
    // z.number().int()는 SDK 변환이 안전 정수 범위(±9e15)를 설명 글에 덧붙여 모델에게 보인다. 정수인지는 validateReport가 본다
    score: z.number().describe("0~100 정수. 이 방(1:1이면 두 사람)의 케미 온도"),
    line: z.string().describe("그 점수에 대한 말투 인물의 한 줄 판정(80자 이하)"),
  })
  .nullable()
  .describe("인트로 응답만 쓴다. 맡지 않은 응답은 null");

const relationship = z
  .object({
    one_line: z.string().describe("관계 한 줄(80자 이하)"),
    to_each_other: z.string().describe("1:1은 서로에게 어떤 존재인지, 단톡은 이 방이 각자에게 어떤 곳인지(200자 이하)"),
    inside_jokes: z.array(z.string()).describe("내부 농담·밈 1~3개(각 80자 이하)"),
    conflict: z.string().describe("갈등 패턴과 풀리는 방식 한두 문장(200자 이하)"),
  })
  .nullable()
  .describe("마무리 응답만 쓴다. 맡지 않은 응답은 null");

const said = evidence.omit({ id: true });
const recap = z
  .object({
    events: z.array(said.extend({ title: z.string(), story: z.string() })).describe("올해의 사건, 큰 것부터"),
    lines: z.array(said.extend({ why: z.string() })).describe("올해의 한마디 후보, 좋은 것부터"),
    awards: z.array(said.extend({ name: z.string().describe("상 이름"), to: z.string().describe("받는 사람의 표시 이름"), reason: z.string() })),
    prophecies: z.array(z.object({ who: z.string().describe("표시 이름 | group"), text: z.string() })).describe("내년 예언"),
  })
  .nullable()
  .describe("연말결산 응답만 쓴다. 맡지 않은 응답은 null");

export const reportSchema = z.object({
  safety: z.object({ flag: z.enum(SAFETY_FLAGS) }),
  declined_topics: z.array(z.enum(DECLINED_TOPICS)),
  reading_notes: z.array(readingNote),
  headline: z.string(),
  dek: z.string(),
  chemistry,
  relationship,
  recap,
  sections: z.array(section),
});

export type Report = z.infer<typeof reportSchema>;

/**
 * 검증이 문단·근거를 지운 까닭(v2.4). 문단: empty(빈 글)·placeholder(풀리지 않는 자리표시자)·too_long·banned(금지 표현)·pii.
 * 근거: evidence_unmatched(원문과 맞지 않고 다시 이을 곳도 없음)·evidence_orphan(남은 문단이 안 씀)·evidence_over_budget(인용 몫 초과).
 * inline_quote·fake_evidence·ungrounded는 v2.4 행에만 있다(v2.5부터 그런 문단을 지우지 않는다: 따옴표만 떼거나 근거 id만 뺀다).
 * v2.8: chemistry_invalid(케미 온도 점수가 0~100 정수가 아니거나 모양이 틀려 케미 온도를 버림).
 * v2.9: persona_quote_unmatched(페르소나 명대사가 그 사람의 실제 메시지와 맞지 않아 뺌). v3.7.1: persona_quote_short(정규화해 두 글자가 안 되는 명대사를 뺌).
 * v4.5: recap_unmatched(AI 결산의 사건·한마디·시상 근거가 그해의 실제 메시지와 맞지 않음), recap_text(AI 결산 글이 길거나 금지 표현·개인정보·자리표시자가 듦).
 * 이것들은 문단 삭제율(partial 판정)에 넣지 않는다
 */
export const DROP_REASONS = [
  "empty",
  "placeholder",
  "too_long",
  "banned",
  "pii",
  "inline_quote",
  "fake_evidence",
  "ungrounded",
  "evidence_unmatched",
  "evidence_orphan",
  "evidence_over_budget",
  "chemistry_invalid",
  "persona_quote_unmatched",
  "persona_quote_short",
  "recap_unmatched",
  "recap_text",
] as const;
export type DropReason = (typeof DROP_REASONS)[number];
/**
 * 저장하는 검증 기록. 숫자·열거값이 대부분이지만 repeats는 모델이 쓴 글의 짧은 구(문자열)를 담는다(대화 원문·이름은 아니다).
 * 그래서 checks는 리포트 내용처럼 다룬다: 로그(console.*)·usage_events·claims·OG 같은 곳으로 옮기지 않고(lib/llm/checksLeak.test가 지킨다),
 * 공유·대화 응답으로 나가는 것은 저장된 리포트 그대로뿐이다(공유 화면은 checks를 HTML에 싣지 않는다: e2e/demo.spec).
 * - relinked: m번호가 틀려 quote가 든 다른 메시지로 다시 이은 근거 수
 * - requoted(v2.5): 정규화·글자 겹침으로 맞춰 quote를 그 메시지의 원문 글자로 바꾼 근거 수
 * - unquoted(v2.5): 원문과 안 맞아 따옴표 문자만 뗀 글 안 인용 수
 * - calls(v2.5): 나눠 쓴 호출마다 결과(ok, 자기 몫 섹션이 없으면 empty, 아니면 오류 코드: max_tokens·timeout·refused·retryable·fatal·limit·invalid_output·not_started)
 * - off_stage(v2.5): 다른 호출 몫의 구성이거나 앞 호출과 같은 사람이라 뺀 섹션 수(삭제율에 넣지 않는다)
 * - repeats(v3.3, 측정용·화면 없음, 모델 글의 구라 문자열이 든다): 리포트 문단(모델 글)에서 가장 많이 되풀이된 짧은 구(어절 1~3개, 공백 빼고 2~6자) 상위 3개와 횟수.
 *   따옴표 속 원문 인용·자리표시자·멤버 이름과 호칭이 든 구는 세지 않는다(2번 이상인 것만). 지우지 않고 세기만 한다
 * - persona_filled(report-28·v3.8.1): 명대사가 3개가 안 돼 그 섹션의 원문 확인을 거친 근거(그 사람의 말)나, v3.8.1부터는 본문에 따옴표로 남은
 *   그 사람의 말로 채운 수
 * - quote_snapped(v4.0.2): 조금 고쳐 쓴 따옴표 대사의 속을 그 메시지의 실제 글자로 바꾼 수
 * - first_trimmed(report-30): 따옴표 밖의 '제일 먼저'·'가장 먼저'에서 최상급을 떼어 '먼저'로 줄인 수
 */
export type ValidationChecks = {
  relinked: number;
  requoted: number;
  unquoted: number;
  dropped_by: Partial<Record<DropReason, number>>;
  calls?: Record<string, string>;
  off_stage?: number;
  repeats?: [string, number][];
  persona_filled?: number;
  first_trimmed?: number;
  quote_snapped?: number;
};

/** 케미 온도(v2.8). score는 0~100 정수, line은 검증을 거친 한 줄(비었을 수 있다) */
export type Chemistry = { score: number; line: string };

/** 저장하는 근거·명대사 한 줄: 페이로드에서 찾은 실제 메시지의 번호·원문 부분·보낸 사람·시각(ISO +09:00) */
export type StoredQuote = { msg_id: string; quote: string; sender: string; at: string };
/** 페르소나(v2.9). 글은 검증을 거쳤고 비었을 수 있다. 명대사는 그 사람의 실제 메시지만. title(v3.3 별명 칩)은 검증을 통과했을 때만 있다(예전 리포트에는 없다) */
export type StoredPersona = Omit<NonNullable<Report["sections"][number]["persona"]>, "quotes" | "title"> & { title?: string; quotes: StoredQuote[] };
/** 관계 카드(v2.9) */
export type StoredRelationship = NonNullable<Report["relationship"]>;

/**
 * AI 결산 장면(v4.5). 사건·한마디는 모두 year(그해)의 실제 메시지에 붙어 있고 날짜·보낸 사람은 그 메시지의 것이다. 사건은 큰 것부터,
 * 한마디는 첫 번째가 뽑힌 말이고 나머지는 후보다. 상은 한 사람에 하나, 근거 말은 그 사람이 보낸 것으로 확인됐을 때만 있다.
 * 예언의 who는 표시 이름이거나 "group"(방 전체·둘 사이)
 */
export type StoredRecap = {
  year: number;
  events: (StoredQuote & { title: string; story: string })[];
  lines: (StoredQuote & { why: string })[];
  awards: { name: string; to: string; reason: string; said?: StoredQuote }[];
  prophecies: { who: string; text: string }[];
};

/**
 * 저장하는 리포트. 근거에는 페이로드에서 찾은 발신자 표시 이름과 시각(ISO +09:00)을 채운다. part는 구성 키이거나 "".
 * checks는 v2.4부터 저장한다(예전 행에는 없고, v2.4 행에는 requoted·unquoted·calls가 없다).
 * v2.8: chemistry는 검증을 통과했을 때만, v3.0에서 사람 섹션의 성격 유형 추측 필드를 뺐다. 예전 행에 남은 값은 화면이 읽지 않는다
 */
export type StoredReport = Omit<Report, "sections" | "chemistry" | "relationship" | "recap"> & {
  checks?: ValidationChecks;
  chemistry?: Chemistry;
  /** v2.9: 검증을 거쳐 남은 것이 있을 때만 */
  relationship?: StoredRelationship;
  /** v4.5: 결산 철의 대화이고 결산 응답에서 남은 것이 있을 때만 */
  recap?: StoredRecap;
  sections: (Omit<Report["sections"][number], "evidence" | "persona"> & {
    evidence: ({ id: string } & StoredQuote)[];
    /** v2.9: 사람 섹션에서 검증을 거쳐 남은 것이 있을 때만 */
    persona?: StoredPersona;
  })[];
};
