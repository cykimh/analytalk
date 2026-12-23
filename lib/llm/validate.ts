// 저장 전 검증(PRD 5장, v2 설계 G7). 서버 전용. 검증을 거치지 않은 문장은 저장하지도 보여 주지도 않는다.
// safety: 구조 검사보다 먼저 원본에서 본다. flag가 none이 아닌 문자열이면 다른 필드가 틀려도 도움 안내로 간다.
// 근거: msg_id가 보낸 줄에 있고 quote가 그 본문의 부분 문자열이어야(원문 일치) 남는다. 어느 문단도 쓰지 않는 근거는 버리고,
//   남은 것을 리포트 전체 MAX_QUOTES_PER_REPORT개까지 앞 섹션부터 센다(고아 근거가 뒤 구성의 몫을 먹지 않게).
//   마지막 구성(마무리) 섹션이 쓰는 근거 몫은 CLOSING_QUOTE_RESERVE개까지 따로 남겨 둔다(앞 섹션이 몫을 다 써도 마무리가 인용을 단다).
// 문단: 풀리지 않는 자리표시자, 금지 표현·개인정보가 든 문단, 너무 긴 문단을 지운다. 남은 문단 키는 섹션마다 p1, p2…
// 구성 키(part)는 그 말투의 구성(TONES[tone].parts)만 남긴다.
// v2.4: 근거의 msg_id가 틀려도(긴 입력에서 m번호를 잘못 옮긴 경우) quote가 든 메시지가 있으면 가장 가까운 번호의 그 메시지로
//   다시 잇는다(relink). 보낸 사람·시각은 이은 메시지의 것이라 카드가 거짓이 되지 않는다. 짧은 quote(정규화해 RELINK_SHORT_CHARS자 미만)는
//   흔한 말("ㅋㅋ")이 엉뚱한 곳에 붙지 않게 가까운 번호(RELINK_NEAR) 안에서만 찾는다. 사람 섹션이면 그 사람이 보낸 메시지를 먼저 본다.
// v2.4: 지운 까닭을 센다(checks.dropped_by). 대화 원문·이름 없는 숫자뿐이라 저장한다(운영에서 문단이 왜 줄었는지 확인용).
// v2.4 Fix 1·v2.5: 금지 표현은 banned.ts의 넷(혐오·차별, 자해·폭력 부추김, 성적 묘사, 성적 지향 단정)과 글자로 쓴 %뿐이다.
// v2.5(2026-11-27 실측 3: 섹션 5·문단 10만 남아 partial. inline_quote 7, ungrounded 3, evidence_orphan 8):
//   - 문단 안 인용(따옴표 대사)은 quoteMatch의 정규화로 원문과 대 본다(띄어쓰기·문장부호·ㅋ 개수·두세 메시지 합침·글자 겹침 80%).
//     그래도 안 맞으면 문단을 지우지 않고 그 따옴표 문자만 떼어 서술로 남긴다(checks.unquoted). 제목·headline·dek도 같다.
//     인용으로 보는 것: "…"·“…”·＂…＂·‘…’·「…」·『…』·〈…〉·《…》 전부, 그리고 말을 옮기는 말(라고·라는·란·라 했다·고 했다·하고·했다·며 등)이
//     바로 뒤에 붙거나 캐치프레이즈·말버릇 같은 말이 바로 앞에 있는 '…'(Fix 3). 인용이 든 문장에 멤버 이름이 나오면 그 멤버의 메시지와,
//     없으면 아무 멤버의 메시지와 대 본다(민지의 말을 철수의 말로 옮긴 따옴표도 떼어진다).
//   - 근거 없는 사람 문단(ungrounded)과 근거 id를 모두 잃은 문단(fake_evidence)도 지우지 않는다(근거 id만 빠진다).
//   - 근거 카드는 실제 메시지처럼 말풍선으로 보이므로 원문 확인은 그대로 하되, 정규화로 맞으면 그 메시지의 원문 글자로 바꿔 넣는다
//     (checks.requoted). m번호의 메시지와 정규화로 안 맞으면 relink(글자 그대로 → 정규화 순)로 찾고, 그래도 없으면 m번호 메시지와
//     글자 겹침 80% 이상일 때 그 메시지 전체를 넣는다. 그래도 못 찾는 카드만 뺀다.
// v2.7: 같은 분에 연달아 보낸 메시지는 한 줄(m<첫 id>+<k>)로 묶여 간다. 근거는 m번호 메시지와 같은 줄의 메시지들을 먼저(그 메시지부터 줄 순서로)
//   글자 그대로 → 정규화 순으로 보고, 맞은 메시지의 번호·보낸 사람·시각·원문으로 바꿔 넣는다(말풍선은 늘 실제 메시지 하나다. relink로 세지 않는다).
//   모델이 줄 머리를 그대로 옮긴 m<id>+<k>는 m<id>로 읽는다. 접은 미디어·반응 칸은 payloadIndex에 없어 근거가 되지 않는다.
// 나머지 모델 글(headline·dek·제목)도 같은 검사(금지 표현·개인정보·글자 수)에 걸리면 비운다. icon·about·part는 허용 모양만 남긴다.
// v2.8: 케미 온도(chemistry: 0~100 정수 점수 + 한 줄)는 범위·모양만 본다.
//   틀리면 그 항목만 버리고(chemistry_invalid) 리포트·섹션은 그대로 둔다. 한 줄들은 제목과 같은 검사(따옴표·금지 표현·개인정보·글자 수)와
//   자리표시자 검사에 걸리면 비운다. 점수·성격 유형 판정 자체는 v2.4 Fix 1·v2.5 정책대로 막지 않는다(금지 넷과 글자로 쓴 %만 막는다).
// v2.9: 사람 섹션의 페르소나(persona)와 관계 카드(relationship)도 칸마다 같은 검사로 비우고, 목록은 비운 칸을 빼고 개수를 자른다.
//   페르소나 명대사는 근거와 같은 대조(verify)로 원문을 확인하고 그 사람이 보낸 메시지만 남긴다(persona_quote_unmatched). 남은 것이 없으면 저장하지 않는다
// 자리표시자 경로 속 범례 기호(A, B…)는 표시 이름으로 바꾼다(모델이 줄의 기호를 그대로 옮겨 쓴 경우).
// v3.3: 페르소나 title(별명 칩)은 제목과 같은 검사 + 2~14자·자리표시자 없음만 남긴다(틀리면 그 칸만 버린다).
//   섹션 문단이 서수(첫 번째·첫째·'잔소리 하나.'·1.)로 시작하면 그 서수 순서로 안정 정렬한다(서수 없는 문단은 제자리, 근거 배치는 문단을 따라간다).
//   말버릇 반복은 지우지 않고 세기만 한다(checks.repeats: 가장 많이 되풀이된 짧은 구 상위 3개)
// report-28(report-26·27 실측: 따옴표 뗀 인용 4·11개, 명대사 2·1·1 → 0·0·1): 사람 섹션 문장이 '<다른 멤버>가 …하면/하자/할 때 "…" 하고'처럼
//   이름 뒤에 다른 사람이 움직인 장면을 닫는 이음이 있고 그 뒤로 이름이 없으면 인용은 섹션 주인의 말도 된다(afterClause).
//   명대사가 3개가 안 되면 그 섹션의 원문 확인을 거친 근거 가운데 그 사람이 보낸 말로 3개까지 채운다(checks.persona_filled)
// v3.8.1(report-28 실측: 명대사 3·1·1, 근거가 1개뿐인 섹션은 채울 것이 없었다): 근거로도 모자라면 그 섹션 본문에 따옴표로 남은 인용 중
//   그 사람이 보낸 메시지 하나에 든 말(정규화 4자 이상, 긴 말부터, 이미 있는 명대사와 겹치는 말은 빼고)로 채운다(checks.persona_filled에 함께 센다)
// report-30(report-29 실측: '제일 먼저'를 막았는데도 8번): 따옴표 밖의 '제일 먼저'·'가장 먼저'는 '먼저'로 줄인다(뜻은 거의 같고 최상급만 빠진다).
//   헤드라인·dek·제목·문단·페르소나·관계 카드·케미 한 줄 모두. 따옴표 속 원문·별명은 그대로 두고, 줄인 수는 checks.first_trimmed
// v3.6(2026-12 report-21 실측: 연달아 보낸 두 메시지를 한 인용으로 옮기며 경계까지 썼다): 모델이 묶음 줄의 경계(BUNDLE_SEP " ¦ ")를 글에 옮겨 쓰면 빈칸 하나로 바꾼다.
//   payload 본문의 "¦"는 모두 전각 "￤"로 바꿔 보내므로 모델 글의 "¦"는 늘 경계다. 따옴표 대조는 정규화가 기호를 지워 그대로 맞는다
// v3.7.1(report-23 실측): 사람 섹션에서 앞 인용을 받아치는(…하면·…하자) 뒤 인용은 둘레에 이름이 없으면 섹션 주인의 말도 대 본다(speakersFor).
//   정규화해 두 글자가 안 되는 명대사(야·응)는 버린다(persona_quote_short)
// v4.5: AI 결산 장면(recap)은 그해의 메시지에 붙은 사건·한마디만 남기고(recap_unmatched), 글은 칸마다 제목과 같은 검사에 자리표시자 없음을 더한다(recap_text).
//   한 칸이라도 걸리면 그 항목을 통째로 뺀다(반쪽짜리 장면을 만들지 않는다). 날짜·보낸 사람은 모델이 아니라 그 메시지에서 온다
import "server-only";
import { MAX_QUOTES_PER_REPORT, PARTIAL_DROP_RATIO } from "@/lib/config";
import { isBannedFor } from "@/lib/payload/banned";
import { BUNDLE_SEP, memberCodes, memberOfAbout, type payloadIndex } from "@/lib/payload/build";
import { hasPII, maskPasswords } from "@/lib/payload/mask";
import { nameForms } from "@/lib/payload/names";
import type { ChatStats } from "@/lib/stats/compute";
import { resolveStat } from "@/lib/stats/paths";
import { type Tone, TONES } from "./concepts";
import { sanitizeNotes } from "./notes";
import { closestSpeech, isSpeech, normalizeQuote, OVERLAP_MIN, originalSpan, overlapRatio, type SpeechIndex, speechIndex } from "./quoteMatch";
import { aiRecapYear, awardCount, RECAP_CHARS, RECAP_LIMITS } from "./recapGuide";
import {
  type Chemistry,
  DECLINED_TOPICS,
  type DropReason,
  type Report,
  reportSchema,
  type StoredPersona,
  type StoredQuote,
  type StoredRecap,
  type StoredRelationship,
  type StoredReport,
  type ValidationChecks,
} from "./schema";

type Index = ReturnType<typeof payloadIndex>;
type IndexLine = Index extends Map<string, infer L> ? L : never;
type StoredSection = StoredReport["sections"][number];
type Paragraph = StoredReport["sections"][number]["paragraphs"][number];

export interface ValidateResult {
  status: "done" | "partial" | "safety" | "failed";
  content: StoredReport | null;
  /** 지운 문단·근거 수. checks는 지운 까닭별 수와 다시 이은 근거 수(failed·safety면 빈 값) */
  dropped: { paragraphs: number; evidence: number; checks: ValidationChecks };
}

/** 다시 잇기(relink): 짧은 quote는 이 번호 거리 안에서만 찾는다 */
export const RELINK_NEAR = 30;
/** 이 글자 수보다 짧은 quote는 가까운 번호에서만 다시 잇는다 */
export const RELINK_SHORT_CHARS = 6;

/** 페이로드 본문의 줄바꿈 표시(build.ts의 render) */
const LINE_BREAK_MARK = " ⏎ ";
/** {{…}} 자리표시자. 허용하는 것은 {{stat:경로}}뿐이다 */
const PLACEHOLDER = /\{\{([^{}]*)\}\}/g;
const STAT = "stat:";

/** 잘린 응답에서 빠졌을 수 있는 뒤쪽 필드의 기본값. safety는 기본값이 없다(없으면 failed) */
const TRUNCATED_DEFAULTS = { declined_topics: [], reading_notes: [], headline: "", dek: "", chemistry: null, sections: [] };


/** 모델 글의 글자 수 상한(코드 포인트). 넘으면 자르지 않고 비운다(자르면 자리표시자가 반쪽이 될 수 있다). system 프롬프트도 알린다 */
/**
 * v2.2: 문단이 3~4문장(120~200자)으로 길어져 문단 상한을 800 → 1000자로 올렸다.
 * v2.3: 문단 지시가 4~7문장 250~400자로 길어져 1000 → 1200자(지시 위쪽 끝 400자의 세 배 여유)
 */
export const MAX_CHARS = {
  headline: 80,
  dek: 200,
  title: 60,
  paragraph: 1200,
  icon: 8,
  chemistryLine: 80,
  // v2.9 페르소나·관계 카드
  personaTitle: 14,
  personaIntro: 80,
  personaTrait: 150,
  personaTag: 20,
  personaHidden: 150,
  personaTip: 100,
  relationLine: 80,
  relationText: 200,
  insideJoke: 80,
} as const;
/** v3.3 페르소나 title(별명 칩)의 글자 수 하한(상한은 MAX_CHARS.personaTitle) */
export const PERSONA_TITLE_MIN = 2;
/** v2.9 목록 개수 상한 */
export const PERSONA_LIMITS = { interests: 5, values: 5, quotes: 5, insideJokes: 3 } as const;
/** v3.7.1 명대사 글자 수 하한(정규화한 글자, 공백·문장부호·자모 반복을 뺀 것) */
const PERSONA_QUOTE_MIN = 2;
/** report-28: 명대사가 이만큼 안 되면 그 섹션 근거 중 그 사람의 말로 채운다(지시는 3~5개) */
export const PERSONA_QUOTE_FILL = 3;
/** v3.8.1: 본문 인용으로 명대사를 채울 때의 글자 수 하한(정규화한 글자). 미안·운동 같은 짧은 말은 명대사로 약하다 */
const PERSONA_FILL_BODY_MIN = 4;
/** v4.5: AI 결산의 말 하나 글자 수 상한. 지시(RECAP_CHARS.line)보다 넉넉히 받는다: 화면에 크게 뜨는 말이라 이보다 길면 뺀다 */
const MAX_RECAP_QUOTE = 80;
const length = (text: string) => Array.from(text).length;

/** 마지막 구성(마무리) 섹션 몫으로 따로 남겨 두는 근거 수. 그 섹션이 쓰는 만큼만(많아야 이만큼) 남긴다 */
export const CLOSING_QUOTE_RESERVE = 2;
/**
 * 글 안의 인용(Fix 2·3). 한국어 독자에게는 어느 따옴표든 그 멤버의 말로 읽히므로 따옴표 모양마다 원문과 대 본다.
 * 곧은·둥근·전각 큰따옴표, 둥근 작은따옴표, 낫표·겹낫표, 꺾쇠·겹꺾쇠는 늘 인용이다(system 프롬프트는 큰따옴표 밖의 것을 쓰지 말라고 한다)
 */
const BRACKET_QUOTE = /"([^"]+)"|“([^”]+)”|＂([^＂]+)＂|‘([^’]+)’|「([^」]+)」|『([^』]+)』|〈([^〉]+)〉|《([^》]+)》/g;
/** 곧은 작은따옴표 '…'. 별명·상 이름·사건명·자막에도 쓰므로 앞뒤 글을 보고 인용인지 정한다(QUOTATIVE·SPEECH_BEFORE·NAMING) */
const SINGLE_QUOTE = /'([^'\n]+)'/g;
/**
 * '…' 바로 뒤(한 칸 띄어도)에 붙으면 말을 옮긴 것으로 보는 말(Fix 3).
 * 라고·라며·라는·라던·라니·라 했다·란·래, 다고·냐고·자고, 고 했다, 하고·하며·했다·한다, 며·면서.
 * '라서'·'라면'·'이고'·'이며'(이다의 활용, 별명 뒤에 흔하다)는 넣지 않는다
 */
const QUOTATIVE = new RegExp(
  `^\\s?(?:${[
    "이?라(?:고|며|면서|는|던|니|더|길래|기에)",
    "이?라(?=\\s|$|[.,!?…])",
    "이?란",
    // '첫 만남' 이래로(그 뒤로)는 뺀다
    "이?래(?!로)",
    "이?랬",
    "(?:다|냐|자)(?:고|며|면서|는)",
    "고(?![가-힣])",
    "하고",
    "하며",
    "하면서",
    "했",
    "한다",
    "하더",
    "하던",
    "하는\\s*말",
    "며",
    "면서",
  ].join("|")})`,
);
/**
 * QUOTATIVE에 걸려도 인용이 아닌 것: 부르는 이름('선톡왕'이라고 불린다·'…'라 부른다), 이름 붙이기('…'라고 이름 붙였다),
 * 이름을 가리키는 '…'라는·'…'란 + 별명·이름·상·사건 같은 말. 부·불로 시작하는 다른 동사(부탁·불평·부인)는 빼 주지 않는다
 */
const NAMING = new RegExp(
  `^\\s?(?:${[
    "이?라(?:고)?\\s*(?:불리|불린|불릴|불러|불렀|부르|부른|부를|부름)",
    "이?라(?:고)?\\s*(?:이름|별명)(?:을|이)?\\s*(?:붙|지)",
    "이?(?:라는|란)\\s*(?:별명|별칭|이름|칭호|호칭|타이틀|수식어|자막|사건|코너|상(?=[을이은의도과와]|\\s|[.,!?]|$))",
  ].join("|")})`,
);
/** 바로 앞(8자 안)에 이런 말이 있으면 '…'는 그 사람이 한 말이다(캐치프레이즈는 '…'다) */
const SPEECH_BEFORE = /(?:캐치프레이즈|말버릇|입버릇|대사|어록|유행어)[^'\n]{0,8}$/;
/** 문장 경계. 따옴표 구간을 덮은 글에서 찾으므로 인용 속 물음표·마침표는 경계가 아니다 */
const SENTENCE_END = /[.!?。\n]/;
/** 이름 바로 뒤에 붙으면 그 사람은 말한 사람이 아니라 듣는 사람·대상이다(민지에게·철수를) */
const NOT_SPEAKER = /^이?(?:에게|한테|께(?!서)|더러|를|을)/;
const blank = (s: string) => " ".repeat(s.length);

/**
 * 원문과 대 볼 보낸 메시지(정규화본, 보낸 순서). 보낸 사람마다 이어 붙인 글까지 처음 쓸 때 한 번만 만든다(리뷰 minor 3).
 * all은 모든 보낸 사람의 것이다(인용이 든 문장에 이름이 없을 때)
 */
type Corpus = { all: () => SpeechIndex[]; of: (senders: string[]) => SpeechIndex[] };
function corpusOf(idx: Index): Corpus {
  let bySender: Map<string, SpeechIndex> | null = null;
  const build = () => {
    if (bySender === null) {
      const lists = new Map<string, string[]>();
      for (const line of idx.values()) {
        const list = lists.get(line.sender) ?? [];
        list.push(toNewlines(line.text));
        lists.set(line.sender, list);
      }
      bySender = new Map(Array.from(lists, ([name, sent]) => [name, speechIndex(sent.map(normalizeQuote), sent)]));
    }
    return bySender;
  };
  return {
    all: () => [...build().values()],
    of: (senders) => senders.flatMap((name) => build().get(name) ?? []),
  };
}

/**
 * 글 안의 인용과 그 자리. masked는 따옴표 구간 전부(인용이 아닌 별명도)와 자리표시자를 같은 길이의 빈칸으로 덮은 글이다:
 * 인용 속 이름·문장부호를 말한 사람·문장 경계로 잘못 보지 않게 한다
 */
function findQuotes(text: string): { quotes: { start: number; end: number; quote: string }[]; masked: string } {
  const quotes: { start: number; end: number; quote: string }[] = [];
  for (const m of text.matchAll(BRACKET_QUOTE)) {
    quotes.push({ start: m.index, end: m.index + m[0].length, quote: m.slice(1).find((g) => g !== undefined) ?? "" });
  }
  // 큰따옴표 속 아포스트로피와 짝이 엇갈리지 않게, 큰따옴표류를 덮은 글에서 작은따옴표를 순서대로 짝짓는다
  const noBrackets = text.replace(BRACKET_QUOTE, blank);
  for (const m of noBrackets.matchAll(SINGLE_QUOTE)) {
    const end = m.index + m[0].length;
    const after = noBrackets.slice(end);
    if (SPEECH_BEFORE.test(noBrackets.slice(0, m.index)) || (QUOTATIVE.test(after) && !NAMING.test(after))) {
      quotes.push({ start: m.index, end, quote: m[1] });
    }
  }
  return { quotes, masked: noBrackets.replace(SINGLE_QUOTE, blank).replace(PLACEHOLDER, blank) };
}

/**
 * 인용이 든 문장(masked 기준)에서 말한 사람으로 볼 수 있는 멤버. 듣는 사람·대상으로만 나온 이름은 뺀다.
 * lo·hi를 주면 문장을 그 구간 안으로 줄인다(한 문장에 인용이 여럿일 때 앞뒤 인용 사이만 본다)
 */
function speakersNear(masked: string, start: number, end: number, members: string[], lo = 0, hi = masked.length): string[] {
  let from = start;
  while (from > lo && !SENTENCE_END.test(masked[from - 1])) from--;
  let to = end;
  while (to < hi && !SENTENCE_END.test(masked[to])) to++;
  const sentence = masked.slice(from, to);
  return members.filter((name) => {
    for (let i = sentence.indexOf(name); i >= 0; i = sentence.indexOf(name, i + 1)) {
      if (!NOT_SPEAKER.test(sentence.slice(i + name.length))) return true;
    }
    return false;
  });
}

/** 앞 인용과 이 인용 사이에 말을 받아치는 이음(…하면·…하자·긁으면)이 있는가: "A" 하면 늘 "B"로 받는다 */
const TURN = /(?:면|자)(?=[\s,]|$)/;
/** report-28: 이름 뒤에서 그 사람이 움직인 장면을 닫는 이음(…하면·…하자·…할 때·…할 때마다). 혼자·여자·남자 같은 말의 '자'는 아니다 */
const CLAUSE_TURN = /(?:(?<=[가-힣])면|(?<=[가-힣])(?<![혼여남])자|\s때(?:마다)?)(?=[\s,])/g;
/**
 * report-28(report-26·27 실측): 사람 섹션에서 '<다른 멤버>가 개소리를 하면 "…" 하고 받는다'·'<다른 멤버>가 흔들릴 때 "…" 같은 말을 던진다'의
 * 인용은 섹션 주인의 말인데 문장의 이름(다른 멤버)과만 대 봐서 따옴표가 떼어졌다. 인용 앞 같은 문장에 이런 이음이 있고,
 * 그 이음 뒤로 인용까지와 인용 뒤 문장 끝까지 멤버 이름이 없으면 참이다(이름은 앞 장면의 사람이다)
 */
function afterClause(masked: string, start: number, end: number, members: string[]): boolean {
  let from = start;
  while (from > 0 && !SENTENCE_END.test(masked[from - 1])) from--;
  let cut = -1;
  for (const m of masked.slice(from, start).matchAll(CLAUSE_TURN)) cut = m.index + m[0].length;
  if (cut < 0) return false;
  return speakersNear(masked, start, end, members, from + cut).length === 0;
}
/**
 * 인용 하나를 대 볼 멤버. null이면 아무 멤버(문장에 이름이 없다). 기본은 예전(Fix 3)대로 그 문장에 나온 멤버다.
 * v3.7.1(report-23 실측): 사람 섹션에서 "<다른 멤버>가 "…" 하면 "…"로 버틴다"처럼 앞 인용을 받아치는 뒤 인용은 섹션 주인의 말인데
 * 앞 사람의 말과 대 봐져 따옴표가 떼어졌다. 그래서 같은 문장의 앞 인용과 이 인용 사이가 받아치는 이음(TURN)으로 끝나고, 이 인용 둘레
 * (앞뒤 인용 사이)에 멤버 이름이 없고, 주인이 문장에 안 나오면 주인의 말도 된다. 나열(쉼표)·하고·하더니·라며로 이은 인용은 예전처럼 문장의 이름만 본다
 * (주인의 말을 다른 멤버의 말로 옮긴 인용은 그대로 떼어진다)
 */
function speakersFor(masked: string, quotes: { start: number; end: number }[], i: number, members: string[], owner: string | null): string[] | null {
  const q = quotes[i];
  const sentence = speakersNear(masked, q.start, q.end, members);
  if (sentence.length === 0) return null;
  if (owner === null || sentence.includes(owner)) return sentence;
  if (afterClause(masked, q.start, q.end, members)) return [...sentence, owner];
  if (i === 0) return sentence;
  const between = masked.slice(quotes[i - 1].end, q.start);
  if (SENTENCE_END.test(between) || !TURN.test(between)) return sentence;
  const hi = i + 1 < quotes.length ? quotes[i + 1].start : masked.length;
  if (speakersNear(masked, q.start, q.end, members, quotes[i - 1].end, hi).length > 0) return sentence;
  return [...sentence, owner];
}

/**
 * 글 안의 인용(따옴표 대사)을 원문과 대 보고, 맞지 않는 인용은 따옴표 문자만 뗀다(v2.5). 고친 글과 뗀 인용 수를 돌려준다.
 * 인용이 든 문장에 멤버 이름이 나오면 그 멤버(들) 중 누군가의 메시지와, 없으면 아무 멤버의 메시지와 대 본다(Fix 3, 대 볼 멤버는 speakersFor).
 * 한 문장에 두 사람이 나오면 둘 중 누구의 말이든 맞으면 된다. 길이 하한은 없다(빈 칸만 든 것은 건너뛴다). owner는 사람 섹션 문단의 주인이다
 * v4.0.2: 조금 고쳐 쓴 인용은 따옴표를 두고 속을 그 메시지의 실제 글자로 바꾼다(snapped)
 */
function unquoteUnmatched(
  text: string,
  corpus: Corpus,
  members: string[],
  owner: string | null = null,
): { text: string; unquoted: number; snapped: number } {
  const { quotes, masked } = findQuotes(text);
  const ordered = [...quotes].sort((a, b) => a.start - b.start);
  // 고칠 인용: said가 null이면 원문에 없는 말(따옴표를 뗀다), 글이면 그 메시지의 실제 글자(속을 바꾼다)
  const wrong = ordered.flatMap((q, i) => {
    const quote = toNewlines(q.quote).trim();
    if (quote === "") return [];
    const speakers = speakersFor(masked, ordered, i, members, owner);
    const nq = normalizeQuote(quote);
    const sources = speakers === null ? corpus.all() : corpus.of(speakers);
    if (isSpeech(nq, sources)) return [];
    // 바꿔 넣는 글에 따옴표·줄바꿈이 있으면 글 속 따옴표 짝이 어긋난다
    const said = closestSpeech(nq, sources)?.replace(/["“”＂]/g, "").replace(/\s+/g, " ").trim();
    return [{ ...q, said: said ? said : null }];
  });
  if (wrong.length === 0) return { text, unquoted: 0, snapped: 0 };
  // 따옴표는 모두 한 글자(UTF-16 한 칸)다. 뒤에서부터 고쳐 앞쪽 자리가 밀리지 않게 한다
  let out = text;
  for (const q of [...wrong].sort((a, b) => b.start - a.start)) {
    const inner = q.said === null ? out.slice(q.start + 1, q.end - 1) : out[q.start] + q.said + out[q.end - 1];
    out = out.slice(0, q.start) + inner + out.slice(q.end);
  }
  const snapped = wrong.filter((q) => q.said !== null).length;
  return { text: out, unquoted: wrong.length - snapped, snapped };
}

/** report-30: 따옴표 밖의 '제일 먼저'·'가장 먼저'(붙여 쓴 것도)에서 최상급만 뗀다 */
const FIRST_SUPERLATIVE = /(?:제일|가장)\s*(?=먼저)/g;
function trimFirstSuperlative(text: string): { text: string; trimmed: number } {
  const { masked } = findQuotes(text);
  let out = "";
  let from = 0;
  let trimmed = 0;
  for (const m of masked.matchAll(FIRST_SUPERLATIVE)) {
    out += text.slice(from, m.index);
    from = m.index + m[0].length;
    trimmed++;
  }
  return trimmed === 0 ? { text, trimmed } : { text: out + text.slice(from), trimmed };
}

/**
 * v3.8.1: 검사를 마친 문단들에 따옴표로 남은 인용(원문과 맞은 것). 정규화해 PERSONA_FILL_BODY_MIN자 이상인 것만, 같은 말은 처음 것 하나,
 * 긴 말부터(길이가 같으면 나온 차례). 명대사 채우기(personaOf)가 그 사람의 메시지에서 다시 찾는다
 */
function bodyQuotes(paragraphs: readonly Paragraph[]): { quote: string; nq: string }[] {
  const seen = new Set<string>();
  const out: { quote: string; nq: string }[] = [];
  for (const p of paragraphs) {
    for (const q of findQuotes(p.text).quotes.sort((a, b) => a.start - b.start)) {
      const quote = toNewlines(q.quote).trim();
      const nq = normalizeQuote(quote);
      if (length(nq) < PERSONA_FILL_BODY_MIN || seen.has(nq)) continue;
      seen.add(nq);
      out.push({ quote, nq });
    }
  }
  return out.sort((a, b) => length(b.nq) - length(a.nq));
}

/**
 * 풀리는 {{stat:경로}} 자리표시자를 뺀 글. 경로 속 표시 이름이 링크 끝과 같은 말(Me·Com)이어도 개인정보로 보지 않게 한다.
 * 풀리지 않는 자리표시자는 남겨서 그 속의 개인정보도 검사한다
 */
const withoutStats = (text: string, stats: ChatStats) =>
  text.replace(PLACEHOLDER, (whole, inner: string) =>
    inner.startsWith(STAT) && resolveStat(inner.slice(STAT.length), stats) !== null ? "" : whole,
  );
/** 저장할 수 없는 까닭(글자 수·금지 표현·개인정보, PRD 5장 1·6). 저장해도 되면 null. members는 커밍아웃을 멤버에게 붙였는지 볼 때 쓴다 */
function unstorable(text: string, max: number, stats: ChatStats, members: readonly string[]): DropReason | null {
  if (length(text) > max) return "too_long";
  if (isBannedFor(text, members)) return "banned";
  if (hasPII(withoutStats(text, stats))) return "pii";
  return null;
}
/** 제목·headline·dek: 원문과 안 맞는 인용은 따옴표를 떼고(v2.5), 그래도 저장할 수 없으면 비운다 */
function clean(text: string, max: number, stats: ChatStats, corpus: Corpus, members: string[], checks: ValidationChecks): string {
  const fixed = unquoteUnmatched(text, corpus, members);
  const plain = trimFirstSuperlative(fixed.text);
  if (unstorable(plain.text, max, stats, members) !== null) return "";
  checks.unquoted += fixed.unquoted;
  if (fixed.snapped > 0) checks.quote_snapped = (checks.quote_snapped ?? 0) + fixed.snapped;
  if (plain.trimmed > 0) checks.first_trimmed = (checks.first_trimmed ?? 0) + plain.trimmed;
  return plain.text;
}
/** 케미 온도 한 줄(v2.8): 풀리지 않는 자리표시자가 있으면 비우고, 나머지는 제목처럼(clean) */
function cleanLine(text: string, max: number, stats: ChatStats, corpus: Corpus, members: string[], checks: ValidationChecks): string {
  if (placeholderCount(text, stats) === null) return "";
  return clean(text, max, stats, corpus, members, checks);
}
/** 이모지 몇 글자만. 글자·숫자가 들었으면(문장을 넣었으면) 비운다 */
const cleanIcon = (icon: string) => {
  const t = icon.trim();
  return length(t) <= MAX_CHARS.icon && !/[\p{L}\p{N}]/u.test(t) ? t : "";
};
const ABOUT_FIXED = new Set(["pair", "group"]);
const toNewlines = (text: string) => text.replaceAll(LINE_BREAK_MARK, "\n");

/** 모델 글에 옮겨 쓴 묶음 경계와 줄바꿈 표시 ⏎(v4.0.2)(앞뒤 빈칸 포함). 빈칸 하나로 바꾼다(v3.6) */
const LEAKED_SEP = new RegExp(`[ \\t]*[${BUNDLE_SEP.trim()}${LINE_BREAK_MARK.trim()}][ \\t]*`, "gu");

/**
 * {{stat:경로}}의 점(.)으로 나뉜 조각 중 범례 기호와 같은 것을 그 표시 이름으로 바꾼다.
 * memberCodes는 표시 이름과 같은 기호를 건너뛰므로 이름을 기호로 잘못 보는 일은 없다. 경로 밖 본문은 고치지 않는다.
 * 모든 모델 글(문단·제목·한 줄·읽은 범위 메모)이 이것을 먼저 거친다: 비밀번호를 가리고(v3.3) 옮겨 쓴 묶음 경계를 지운다(v3.6)
 */
function codesToNames(members: string[]): (text: string) => string {
  const codes = memberCodes(members);
  const nameOf = new Map(codes.map((code, i) => [code, members[i]]));
  // v3.3: 모델이 쓴 글에 비밀번호가 있으면 저장 전에 가린다(대화 본문은 이미 같은 규칙으로 가려 따옴표 대조는 그대로 맞는다)
  return (text) =>
    maskPasswords(text).replace(LEAKED_SEP, " ").replace(PLACEHOLDER, (whole, inner: string) =>
      inner.startsWith(STAT)
        ? `{{${STAT}${inner
            .slice(STAT.length)
            .split(".")
            .map((part) => nameOf.get(part) ?? part)
            .join(".")}}}`
        : whole,
    );
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * 원본의 safety.flag(대소문자·앞뒤 공백 정리). 문자열이 아니면 null.
 * SDK 스키마 변환이 enum·min/max를 설명으로만 넘겨 API가 강제하지 않으므로, 표에 없는 값("self-harm" 등)도 온다
 */
function rawSafetyFlag(raw: unknown): string | null {
  if (!isRecord(raw) || !isRecord(raw.safety) || typeof raw.safety.flag !== "string") return null;
  return raw.safety.flag.trim().toLowerCase();
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
/** v2.9 페르소나 손질: 객체가 아니면 null, 칸의 모양이 틀리면 빈 글·빈 목록(그 칸만 버린다) */
function preparePersona(v: unknown): unknown {
  if (!isRecord(v)) return null;
  const t = isRecord(v.traits) ? v.traits : {};
  return {
    title: str(v.title),
    intro: str(v.intro),
    traits: { communication: str(t.communication), emotion: str(t.emotion), humor: str(t.humor), energy: str(t.energy) },
    interests: strs(v.interests),
    values: strs(v.values),
    quotes: Array.isArray(v.quotes) ? v.quotes.filter((q) => isRecord(q) && typeof q.msg_id === "string" && typeof q.quote === "string") : [],
    hidden: str(v.hidden),
    tip: str(v.tip),
  };
}
/** v2.9 관계 카드 손질 */
function prepareRelationship(v: unknown): unknown {
  if (!isRecord(v)) return null;
  return { one_line: str(v.one_line), to_each_other: str(v.to_each_other), inside_jokes: strs(v.inside_jokes), conflict: str(v.conflict) };
}

/** v4.5 AI 결산 손질: 객체가 아니면 null, 목록이 아니면 빈 목록, 칸이 글이 아니면 빈 글(그 항목만 뒤에서 빠진다) */
function prepareRecap(v: unknown): unknown {
  if (!isRecord(v)) return null;
  const rows = (list: unknown, keys: readonly string[]) =>
    Array.isArray(list) ? list.filter(isRecord).map((x) => Object.fromEntries(keys.map((k) => [k, str(x[k])]))) : [];
  return {
    events: rows(v.events, ["msg_id", "quote", "title", "story"]),
    lines: rows(v.lines, ["msg_id", "quote", "why"]),
    awards: rows(v.awards, ["msg_id", "quote", "name", "to", "reason"]),
    prophecies: rows(v.prophecies, ["who", "text"]),
  };
}

/** 케미 온도의 모양(정수 점수 + 글). 범위(0~100)는 validateReport가 본다 */
const isChemistryShape = (v: unknown): v is Chemistry =>
  isRecord(v) && typeof v.score === "number" && Number.isInteger(v.score) && typeof v.line === "string";

/**
 * 구조 검사 전 손질. truncated면 빠진 뒤쪽 필드에 기본값을 넣는다. safety는 정리한 "none"으로 맞춘다.
 * declined_topics는 참고용이고 API가 enum을 강제하지 않으므로, 모르는 값은 버린다.
 * part가 없는 섹션(v1 모양 출력)은 part를 ""로 둔다(구성 키는 뒤에서 어차피 정리한다).
 * v2.8: 케미 온도는 그 항목만 버리면 되므로 모양이 틀리거나 없으면(예전 출력) chemistry는 null로 둔다(리포트가 failed가 되지 않게)
 */
function prepare(raw: unknown, truncated: boolean): unknown {
  if (!isRecord(raw)) return raw;
  const obj: Record<string, unknown> = truncated ? { ...TRUNCATED_DEFAULTS, ...raw } : { ...raw };
  if (rawSafetyFlag(raw) === "none") obj.safety = { flag: "none" };
  if (Array.isArray(obj.declined_topics)) {
    obj.declined_topics = obj.declined_topics.filter((t) => (DECLINED_TOPICS as readonly unknown[]).includes(t));
  }
  if (!isChemistryShape(obj.chemistry)) obj.chemistry = null;
  obj.relationship = prepareRelationship(obj.relationship);
  obj.recap = prepareRecap(obj.recap);
  if (Array.isArray(obj.sections)) {
    obj.sections = obj.sections.map((s) =>
      isRecord(s)
        ? {
            ...s,
            part: s.part === undefined ? "" : s.part,
            persona: preparePersona(s.persona),
          }
        : s,
    );
  }
  return obj;
}

/** 자리표시자가 모두 {{stat:경로}}이고 resolveStat으로 풀리면 그 개수, 하나라도 아니면 null */
function placeholderCount(text: string, stats: ChatStats): number | null {
  let n = 0;
  for (const [, inner] of text.matchAll(PLACEHOLDER)) {
    if (!inner.startsWith(STAT) || resolveStat(inner.slice(STAT.length), stats) === null) return null;
    n++;
  }
  return n;
}

/** m번호(m123) → 123. 모양이 다르면 null */
const refNumber = (ref: string) => (/^m\d+$/.test(ref) ? Number(ref.slice(1)) : null);
/** 묶음 줄 머리를 그대로 옮긴 m번호(m123+4)는 m123으로 읽는다(v2.7) */
const claimedRef = (ref: string) => ref.trim().replace(/^(m\d+)\+\d+$/, "$1");

/**
 * quote가 든 메시지 중 claimed(모델이 적은 m번호)에 가장 가까운 것(v2.4 relink). 글자 그대로 든 메시지가 있으면 그것만,
 * 없으면 정규화본이 든 메시지에서 고른다(v2.5). 없으면 null.
 * prefer(사람 섹션의 그 사람)가 보낸 메시지가 있으면 그중에서만 고른다. 짧은 quote(정규화해 RELINK_SHORT_CHARS자 미만)는 RELINK_NEAR 안에서만
 */
function relink(lines: NumberedLine[], claimed: string, quote: string, nq: string, prefer: string | null) {
  const at = refNumber(claimed);
  const short = length(nq) < RELINK_SHORT_CHARS;
  if (short && at === null) return null;
  const near = lines.filter((x) => !short || Math.abs(x.n - at!) <= RELINK_NEAR);
  const exact = near.filter((x) => toNewlines(x.line.text).includes(quote));
  const found = exact.length > 0 ? exact : near.filter((x) => x.norm().includes(nq));
  const pool = prefer !== null && found.some((x) => x.line.sender === prefer) ? found.filter((x) => x.line.sender === prefer) : found;
  if (pool.length === 0) return null;
  const distance = (n: number) => (at === null ? n : Math.abs(n - at));
  return pool.reduce((best, x) => (distance(x.n) < distance(best.n) ? x : best));
}

/** 번호 붙은 보낸 줄. 정규화본은 처음 볼 때 만든다 */
type NumberedLine = { ref: string; n: number; line: IndexLine; norm: () => string };

// ===== v3.3 서수 문단 정렬 =====

const ORDINAL_COUNT = ["첫", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉", "열"];
const ORDINAL_JJAE = ["첫째", "둘째", "셋째", "넷째", "다섯째", "여섯째", "일곱째", "여덟째", "아홉째", "열째"];
const ORDINAL_NATIVE = ["하나", "둘", "셋", "넷", "다섯", "여섯", "일곱", "여덟", "아홉", "열"];
const CIRCLED = "①②③④⑤⑥⑦⑧⑨⑩";
const alt = (words: readonly string[]) => [...words].sort((a, b) => b.length - a.length).join("|");
/** 첫 번째·두번째 … */
const ORDINAL_BEONJJAE = new RegExp(`^(${alt(ORDINAL_COUNT)})\\s?번째`);
/** 첫째·둘째 …: 뒤에 문장부호나 '로' (첫째 날·첫째는 맏이 같은 말은 서수로 보지 않는다) */
const ORDINAL_JJAE_RE = new RegExp(`^(${alt(ORDINAL_JJAE)})(?:로)?[,.:·)]|^(${alt(ORDINAL_JJAE)})로\\s`);
/** '잔소리 하나.'·'하나:'·'잔소리 1.'·'1)': 앞에 두 글자 이상 말 하나까지('이 둘,'·'그 셋은'은 서수가 아니다), 서수 바로 뒤에 문장부호 */
const ORDINAL_COUNTED = new RegExp(`^(?:[^\\s.!?,]{2,8}\\s)?(${alt(ORDINAL_NATIVE)}|\\d{1,2})(?:[.:·)!]|,(?!\\d))`);

/** 문단 첫머리의 서수(1부터). 없으면 null. 앞의 따옴표·괄호·이모지 같은 기호는 건너뛴다 */
export function ordinalOf(text: string): number | null {
  const first = text.trimStart()[0];
  if (first !== undefined && CIRCLED.includes(first)) return CIRCLED.indexOf(first) + 1;
  const t = text.trimStart().replace(/^[^\p{L}\p{N}]+/u, "");
  const a = ORDINAL_BEONJJAE.exec(t);
  if (a) return ORDINAL_COUNT.indexOf(a[1]) + 1;
  const b = ORDINAL_JJAE_RE.exec(t);
  if (b) return ORDINAL_JJAE.indexOf(b[1] ?? b[2]) + 1;
  const c = ORDINAL_COUNTED.exec(t);
  if (c) return /^\d/.test(c[1]) ? Number(c[1]) : ORDINAL_NATIVE.indexOf(c[1]) + 1;
  return null;
}

/**
 * 서수로 시작하는 문단이 둘 이상이고 서수가 1부터 겹침 없이 이어질 때(1,2,3 …)만 그 문단들을 서수 순서로 정렬한다. 서수 없는 문단은 제자리.
 * "두 번째로 많은 …"·"결국 둘, …"처럼 서술 문장이 서수로 읽힌 것(1부터 아니거나 겹침)은 순서를 바꾸지 않는다.
 * 예: [소개, 둘째, 첫째, 맺음] → [소개, 첫째, 둘째, 맺음]
 */
export function sortByOrdinal<T extends { text: string }>(paragraphs: T[]): T[] {
  const ranked = paragraphs.flatMap((p, i) => {
    const n = ordinalOf(p.text);
    return n === null ? [] : [{ p, n, i }];
  });
  if (ranked.length < 2) return paragraphs;
  if (![...ranked].sort((a, b) => a.n - b.n).every((x, k) => x.n === k + 1)) return paragraphs;
  const slots = ranked.map((x) => x.i);
  const sorted = [...ranked].sort((a, b) => a.n - b.n || a.i - b.i);
  const out = [...paragraphs];
  slots.forEach((slot, k) => (out[slot] = sorted[k].p));
  return out;
}

// ===== v3.3 말버릇 반복 세기 =====

/** 짧은 구: 어절 1~maxWords개, 공백을 뺀 글자 수 minChars~maxChars. 2번 이상 나온 것 중 상위 top개 */
export const REPEAT_RULES = { maxWords: 3, minChars: 2, maxChars: 6, top: 3, minCount: 2 } as const;
/**
 * 말버릇이 아닌 흔한 어절(지시어·'이 방'·있다/없다/했다 같은 끝말·접속어·흔한 명사). 구의 어절이 모두 이것이면 세지 않는다
 * (데모 리포트에서 '이 방의'·'않는다'가 말버릇보다 위에 올라왔다). '그래도'·'또'·'다'처럼 말버릇에 섞이는 말은 넣지 않는다
 */
const REPEAT_STOP = new Set([
  "이", "그", "저", "더", "잘", "안", "못", "늘", "한", "두", "수", "것", "것이다", "때", "때마다",
  "방", "방의", "방은", "방이", "방에", "방에서", "방을", "방에는",
  "있다", "없다", "있는", "없는", "있었다", "없었다", "했다", "한다", "하는", "된다", "됐다", "이다", "않는다", "않았다", "않고", "같은", "같다",
  "그리고", "하지만", "그런데", "그래서", "그러다", "그러면",
  "사람", "사람은", "사람이", "멤버", "멤버들", "멤버들이", "대화", "대화가", "대화를", "대화는", "메시지", "말", "말을", "말이",
]);

/**
 * 리포트 문단(모델 글)에서 가장 많이 되풀이된 짧은 구(측정용). 따옴표 구간(원문 인용·별명)과 자리표시자는 덮고, 문장 안에서만 어절을 잇는다.
 * names(멤버 이름·이름 꼴·호칭)가 든 어절이 있는 구, 어절이 모두 흔한 말(REPEAT_STOP)인 구는 세지 않는다. 긴 구가 짧은 구 횟수의 80% 이상이면 짧은 구는 뺀다(다 보여 ⊃ 보여).
 * 많은 순 → 긴 구 → 가나다
 */
export function repeatedPhrases(texts: readonly string[], names: readonly string[]): [string, number][] {
  const forms = [...new Set(names.flatMap((n) => [n.trim().toLowerCase(), ...nameForms(n)]).filter((f) => length(f) >= 2))];
  const named = (word: string) => {
    const w = word.toLowerCase();
    return forms.some((f) => w.includes(f));
  };
  const counts = new Map<string, number>();
  for (const text of texts) {
    for (const sentence of findQuotes(text).masked.split(/[.!?…\n]+/)) {
      const words = sentence
        .split(/\s+/)
        .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
        .filter((w) => w !== "");
      for (let i = 0; i < words.length; i++) {
        for (let n = 1; n <= REPEAT_RULES.maxWords && i + n <= words.length; n++) {
          const run = words.slice(i, i + n);
          const chars = length(run.join(""));
          if (chars > REPEAT_RULES.maxChars) break;
          if (chars < REPEAT_RULES.minChars || run.some(named) || run.every((w) => REPEAT_STOP.has(w))) continue;
          const phrase = run.join(" ");
          counts.set(phrase, (counts.get(phrase) ?? 0) + 1);
        }
      }
    }
  }
  const repeated = [...counts].filter(([, c]) => c >= REPEAT_RULES.minCount);
  const inside = (short: string, long: string) => long !== short && ` ${long} `.includes(` ${short} `);
  const kept = repeated.filter(([phrase, c]) => !repeated.some(([other, oc]) => inside(phrase, other) && oc >= c * 0.8));
  return kept
    .sort(([a, x], [b, y]) => y - x || length(b) - length(a) || (a < b ? -1 : a > b ? 1 : 0))
    .slice(0, REPEAT_RULES.top);
}

/**
 * 구조만 본다(v2.5: 나눠 쓴 호출마다 먼저 보고 합친다). safety가 먼저다: 걸린 응답이 구조 검사에서 failed가 되면 도움 안내 대신
 * [다시 쓰기]가 보이고, 같은 위험 대화가 다시 유료 호출로 간다. truncated면 빠진 뒤쪽 필드에 기본값을 넣는다
 */
export function parseReport(raw: unknown, truncated: boolean): { kind: "safety" } | { kind: "failed" } | { kind: "report"; report: Report } {
  const flag = rawSafetyFlag(raw);
  if (flag !== null && flag !== "none") return { kind: "safety" };
  const parsed = reportSchema.safeParse(prepare(raw, truncated));
  return parsed.success ? { kind: "report", report: parsed.data } : { kind: "failed" };
}

const emptyChecks = (): ValidationChecks => ({ relinked: 0, requoted: 0, unquoted: 0, dropped_by: {} });

export function validateReport(
  raw: unknown,
  idx: Index,
  stats: ChatStats,
  opts: { truncated: boolean; tone: Tone; members: string[] },
): ValidateResult {
  const none = { paragraphs: 0, evidence: 0, checks: emptyChecks() };
  const parsed = parseReport(raw, opts.truncated);
  if (parsed.kind !== "report") return { status: parsed.kind, content: null, dropped: none };
  const { report } = parsed;

  const named = codesToNames(opts.members);
  // about에 범례 기호(B, G…)를 그대로 쓴 섹션은 그 표시 이름으로 본다(v2.5 지시가 사람을 기호로 부른다, 리뷰 minor 6).
  // v3.15: 줄인 이름도 한 멤버에만 맞으면 그 사람(memberOfAbout)
  const aboutOf = (about: string) => (ABOUT_FIXED.has(about) ? about : (memberOfAbout(about, opts.members) ?? about));
  const parts = new Set<string>(TONES[opts.tone].parts.map((p) => p.key));
  const closingPart = TONES[opts.tone].parts.at(-1)?.key;
  const people = Object.keys(stats.byPerson);
  // 글 안의 인용을 맞춰 볼 보낸 메시지(정규화본). 인용이 있을 때 한 번만 만든다
  const corpus = corpusOf(idx);
  const paragraphsIn = report.sections.reduce((n, s) => n + s.paragraphs.length, 0);
  const evidenceIn = report.sections.reduce((n, s) => n + s.evidence.length, 0);
  const checks = emptyChecks();
  const drop = (reason: DropReason, n = 1) => {
    if (n > 0) checks.dropped_by[reason] = (checks.dropped_by[reason] ?? 0) + n;
  };
  // 다시 잇기에 쓰는 번호 붙은 줄 목록. 틀린 근거가 있을 때 한 번만 만든다
  let numbered: NumberedLine[] | null = null;
  const lines = () =>
    (numbered ??= Array.from(idx, ([ref, line]): NumberedLine => {
      let norm: string | null = null;
      return { ref, n: refNumber(ref) ?? -1, line, norm: () => (norm ??= normalizeQuote(toNewlines(line.text))) };
    }).filter((x) => x.n >= 0));

  // 묶음 줄(lineRef)마다 그 줄의 메시지들(줄 순서). 묶음 근거가 있을 때 한 번만 만든다
  let byLine: Map<string, [string, IndexLine][]> | null = null;
  /** ref 메시지와 같은 줄의 메시지들: ref가 먼저, 나머지는 줄 순서. 묶음이 아니면 ref 하나 */
  const lineOf = (ref: string, line: IndexLine): [string, IndexLine][] => {
    if (line.lineRef === undefined) return [[ref, line]];
    if (byLine === null) {
      const map = new Map<string, [string, IndexLine][]>();
      for (const entry of idx) {
        if (entry[1].lineRef === undefined) continue;
        const list = map.get(entry[1].lineRef) ?? [];
        list.push(entry);
        map.set(entry[1].lineRef, list);
      }
      byLine = map;
    }
    return [[ref, line], ...(byLine.get(line.lineRef) ?? []).filter(([r]) => r !== ref)];
  };

  /**
   * 근거 하나를 원문에 맞춘다(v2.5, v2.7). m번호 메시지와 같은 줄의 메시지들에서 글자 그대로 → 정규화 구간, 그다음 relink(글자 그대로·정규화),
   * 마지막으로 같은 줄 메시지와 글자 겹침 순. 정규화·겹침으로 맞으면 quote를 그 메시지의 원문 글자로 바꾼다. 못 찾으면 null
   */
  const verify = (e: Report["sections"][number]["evidence"][number], prefer: string | null): StoredSection["evidence"][number] | null => {
    const quote = toNewlines(e.quote);
    const claimed = claimedRef(e.msg_id);
    const line = idx.get(claimed);
    const mates = line ? lineOf(claimed, line).map(([ref, l]) => ({ ref, l, text: toNewlines(l.text) })) : [];
    const card = (ref: string, l: IndexLine, q: string) => ({ id: e.id, msg_id: ref, quote: q, sender: l.sender, at: l.at });
    const exact = mates.find((x) => x.text.includes(quote));
    if (exact) return card(exact.ref, exact.l, quote);
    const nq = normalizeQuote(quote);
    if (nq === "") return null;
    for (const x of mates) {
      const span = originalSpan(x.text, nq);
      if (span !== null) {
        checks.requoted++;
        return card(x.ref, x.l, span);
      }
    }
    const found = relink(lines(), claimed, quote, nq, prefer);
    if (found) {
      const text = toNewlines(found.line.text);
      const isExact = text.includes(quote);
      checks.relinked++;
      if (!isExact) checks.requoted++;
      return card(found.ref, found.line, isExact ? quote : originalSpan(text, nq)!);
    }
    const close = mates.find((x) => overlapRatio(nq, normalizeQuote(x.text)) >= OVERLAP_MIN);
    if (close) {
      checks.requoted++;
      return card(close.ref, close.l, close.text);
    }
    return null;
  };

  // 1차: 섹션마다 남을 문단과 그 문단이 쓰는 근거를 정한다. 근거 몫과 상관없이 정해진다
  const judged = report.sections.flatMap((section) => {
    // 1) 근거: 원문과 맞는 것만(verify), 같은 id는 처음 것만
    const about = aboutOf(section.about);
    const aboutPerson = people.includes(about);
    const valid: StoredSection["evidence"] = [];
    for (const e of section.evidence) {
      const ok = e.quote.trim() === "" || valid.some((v) => v.id === e.id) ? null : verify(e, aboutPerson ? about : null);
      if (ok === null) drop("evidence_unmatched");
      else valid.push(ok);
    }
    const verified = new Set(valid.map((e) => e.id));

    // 2) 문단: 원문과 안 맞는 인용은 따옴표만 떼고(v2.5), 글 검사(빈 글·자리표시자·글자 수·금지 표현·개인정보)에 걸리면 지운다.
    // evidence_ids는 원문과 맞은 것만 남긴다. 근거를 모두 잃었거나 근거가 없는 사람 문단도 남는다(v2.5)
    const paragraphs = section.paragraphs.flatMap((p): Paragraph[] => {
      const fixed = unquoteUnmatched(named(p.text), corpus, opts.members, aboutPerson ? about : null);
      const plain = trimFirstSuperlative(fixed.text);
      const text = plain.text;
      // 지울 까닭을 앞에서부터 하나 고른다(빈 글 → 자리표시자 → 글자 수·금지 표현·개인정보)
      const why: DropReason | null =
        text.trim() === "" ? "empty" : placeholderCount(text, stats) === null ? "placeholder" : unstorable(text, MAX_CHARS.paragraph, stats, opts.members);
      if (why !== null) {
        drop(why);
        return [];
      }
      checks.unquoted += fixed.unquoted;
      if (fixed.snapped > 0) checks.quote_snapped = (checks.quote_snapped ?? 0) + fixed.snapped;
      if (plain.trimmed > 0) checks.first_trimmed = (checks.first_trimmed ?? 0) + plain.trimmed;
      return [{ key: p.key, text, evidence_ids: p.evidence_ids.filter((id) => verified.has(id)) }];
    });
    // 남는 문단이 쓰는 근거만 몫을 센다(고아 근거는 버린다)
    const used = new Set(paragraphs.flatMap((p) => p.evidence_ids));
    drop("evidence_orphan", valid.filter((e) => !used.has(e.id)).length);
    // 문단이 다 지워진 섹션은 빼고, 그 근거는 몫에서 쓰지 않는다
    if (paragraphs.length === 0) return [];
    return [{ section: { ...section, about }, aboutPerson, paragraphs, wanted: valid.filter((e) => used.has(e.id)) }];
  });

  // 2차: 근거 몫을 앞 섹션부터 나눈다. 마무리 섹션이 쓰는 근거는 CLOSING_QUOTE_RESERVE개까지 미리 떼어 둔다
  const isClosing = (s: { section: { part: string } }) => s.section.part === closingPart;
  let quotesLeft = MAX_QUOTES_PER_REPORT;
  let reserveLeft = Math.min(
    CLOSING_QUOTE_RESERVE,
    quotesLeft,
    judged.filter(isClosing).reduce((n, s) => n + s.wanted.length, 0),
  );
  let paragraphsOut = 0;
  let evidenceOut = 0;
  /** 칸 하나(제목과 같은 검사) */
  const line = (text: string, max: number) => cleanLine(named(text), max, stats, corpus, opts.members, checks);
  /** 목록: 칸마다 검사하고 비운 칸은 빼고 limit개까지 */
  const list = (items: string[], max: number, limit: number, fix: (t: string) => string = (t) => t.trim()) =>
    items
      .map((t) => line(fix(t), max))
      .filter((t) => t !== "")
      .slice(0, limit);
  /**
   * v3.3 별명 칩: 앞의 🏆·감싼 따옴표를 떼고 제목과 같은 검사(line). 자리표시자·줄바꿈이 있거나 PERSONA_TITLE_MIN~personaTitle자가 아니면 빈 글(그 칸만 버린다)
   */
  const personaTitle = (raw: string): string => {
    const t = raw
      .trim()
      .replace(/^🏆\uFE0F?\s*/u, "")
      .replace(/^['"‘’“”「『]+|['"‘’“”」』]+$/gu, "")
      .trim();
    if (t.includes("{{") || /[\n\r]/.test(t)) return "";
    const kept = line(t, MAX_CHARS.personaTitle);
    return length(kept) >= PERSONA_TITLE_MIN ? kept : "";
  };
  /** v2.9 페르소나: 사람 섹션만. 남은 것이 없으면 null */
  const personaOf = (
    raw: NonNullable<Report["sections"][number]["persona"]>,
    person: string,
    sectionEvidence: StoredSection["evidence"],
    paragraphs: Paragraph[],
  ): StoredPersona | null => {
    const quotes: StoredQuote[] = [];
    for (const q of raw.quotes) {
      if (quotes.length >= PERSONA_LIMITS.quotes) break;
      const found = q.quote.trim() === "" ? null : verify({ id: "", msg_id: q.msg_id, quote: q.quote }, person);
      if (found === null || found.sender !== person) {
        drop("persona_quote_unmatched");
        continue;
      }
      // v3.7.1: 한 글자 대답(야·응·ㅋㅋ)은 명대사가 아니다(report-23 실측: 대화 맨 앞 줄의 야·응이 칩으로 나갔다)
      if (length(normalizeQuote(found.quote)) < PERSONA_QUOTE_MIN) {
        drop("persona_quote_short");
        continue;
      }
      if (quotes.some((x) => x.msg_id === found.msg_id)) continue;
      quotes.push({ msg_id: found.msg_id, quote: found.quote, sender: found.sender, at: found.at });
    }
    // report-28: 명대사가 모자라면 이 섹션에서 원문 확인을 거친 근거 중 그 사람이 보낸 말로 채운다(report-27 실측: 0·0·1개)
    for (const e of sectionEvidence) {
      if (quotes.length >= PERSONA_QUOTE_FILL) break;
      if (e.sender !== person || length(normalizeQuote(e.quote)) < PERSONA_QUOTE_MIN || quotes.some((x) => x.msg_id === e.msg_id)) continue;
      quotes.push({ msg_id: e.msg_id, quote: e.quote, sender: e.sender, at: e.at });
      checks.persona_filled = (checks.persona_filled ?? 0) + 1;
    }
    // v3.8.1: 그래도 모자라면 이 섹션 본문에 따옴표로 남은 인용 가운데 그 사람이 보낸 메시지 하나에 든 말로 채운다(report-28 실측: 근거가
    // 1개뿐인 섹션은 1개에 그쳤다). 긴 말부터, 이미 있는 명대사와 같거나 그 안에 든 말은 건너뛰고, 그 말이 든 그 사람의 가장 이른 메시지를 단다
    if (quotes.length < PERSONA_QUOTE_FILL) {
      const own = lines().filter((x) => x.line.sender === person);
      for (const { quote, nq } of bodyQuotes(paragraphs)) {
        if (quotes.length >= PERSONA_QUOTE_FILL) break;
        if (quotes.some((x) => normalizeQuote(x.quote).includes(nq) || nq.includes(normalizeQuote(x.quote)))) continue;
        const hit = own.find((x) => !quotes.some((y) => y.msg_id === x.ref) && x.norm().includes(nq));
        if (hit === undefined) continue;
        const text = toNewlines(hit.line.text);
        quotes.push({ msg_id: hit.ref, quote: text.includes(quote) ? quote : (originalSpan(text, nq) ?? quote), sender: person, at: hit.line.at });
        checks.persona_filled = (checks.persona_filled ?? 0) + 1;
      }
    }
    const title = personaTitle(raw.title);
    const persona: StoredPersona = {
      ...(title === "" ? {} : { title }),
      intro: line(raw.intro, MAX_CHARS.personaIntro),
      traits: {
        communication: line(raw.traits.communication, MAX_CHARS.personaTrait),
        emotion: line(raw.traits.emotion, MAX_CHARS.personaTrait),
        humor: line(raw.traits.humor, MAX_CHARS.personaTrait),
        energy: line(raw.traits.energy, MAX_CHARS.personaTrait),
      },
      interests: list(raw.interests, MAX_CHARS.personaTag, PERSONA_LIMITS.interests),
      // 해시태그는 #·띄어쓰기를 뗀다(화면이 #을 붙인다)
      values: list(raw.values, MAX_CHARS.personaTag, PERSONA_LIMITS.values, (t) => t.replace(/[#\s]/g, "")),
      quotes,
      hidden: line(raw.hidden, MAX_CHARS.personaHidden),
      tip: line(raw.tip, MAX_CHARS.personaTip),
    };
    const empty =
      [title, persona.intro, persona.hidden, persona.tip, ...Object.values(persona.traits)].every((t) => t === "") &&
      persona.interests.length + persona.values.length + quotes.length === 0;
    return empty ? null : persona;
  };
  /** v4.5 AI 결산 장면. 결산할 해가 아니거나 남은 것이 없으면 null */
  const recapOf = (raw: NonNullable<Report["recap"]>): StoredRecap | null => {
    const year = aiRecapYear(stats);
    if (year === null) return null;
    /** 글 한 칸. 비었거나 자리표시자가 있거나 검사에 걸리면 빈 글(그 항목을 뺀다) */
    const text = (t: string, max: number) => (t.includes("{{") ? "" : line(t.trim(), max));
    /** 그해에 실제로 오간 말. 너무 짧거나(한 글자 대답) 너무 길면 화면에 크게 띄울 수 없다 */
    const said = (x: { msg_id: string; quote: string }, prefer: string | null): StoredQuote | null => {
      const found = x.quote.trim() === "" ? null : verify({ id: "", ...x }, prefer);
      if (found === null || !found.at.startsWith(`${year}-`)) return null;
      const quote = found.quote.trim();
      return length(normalizeQuote(quote)) < PERSONA_QUOTE_MIN || length(quote) > MAX_RECAP_QUOTE ? null : { msg_id: found.msg_id, quote, sender: found.sender, at: found.at };
    };
    const seen = new Set<string>();
    const lose = (reason: "recap_unmatched" | "recap_text"): [] => {
      drop(reason);
      return [];
    };
    /** 말 하나 + 글 몇 칸으로 된 항목. 같은 메시지를 두 번 쓰지 않는다 */
    const item = <T extends { msg_id: string; quote: string }, K extends string>(x: T, texts: Record<K, string>): [StoredQuote & Record<K, string>] | [] => {
      if (Object.values(texts).some((t) => t === "")) return lose("recap_text");
      const found = said(x, null);
      if (found === null || seen.has(found.msg_id)) return lose("recap_unmatched");
      seen.add(found.msg_id);
      return [{ ...texts, ...found }];
    };
    const events = raw.events
      .flatMap((x) => item(x, { title: text(x.title, RECAP_CHARS.eventTitle), story: text(x.story, RECAP_CHARS.story) }))
      .slice(0, RECAP_LIMITS.events.keep);
    seen.clear();
    const lines = raw.lines.flatMap((x) => item(x, { why: text(x.why, RECAP_CHARS.why) })).slice(0, RECAP_LIMITS.lines.keep);

    const winners = new Set<string>();
    const awards = raw.awards
      .flatMap((x): StoredRecap["awards"] => {
        const to = memberOfAbout(x.to, opts.members);
        const [name, reason] = [text(x.name, RECAP_CHARS.awardName), text(x.reason, RECAP_CHARS.reason)];
        if (to === null || !people.includes(to) || winners.has(to) || name === "" || reason === "") return lose("recap_text");
        winners.add(to);
        // 상은 인물의 판정이라 근거 말이 안 맞아도 남긴다. 다른 사람의 말이면 붙이지 않는다
        const proof = said(x, to);
        if (proof === null || proof.sender !== to) {
          drop("recap_unmatched");
          return [{ name, to, reason }];
        }
        return [{ name, to, reason, said: proof }];
      })
      .slice(0, awardCount(stats));

    const told = new Set<string>();
    const prophecies = raw.prophecies
      .flatMap((x): StoredRecap["prophecies"] => {
        const who = ABOUT_FIXED.has(x.who.trim()) ? "group" : memberOfAbout(x.who, opts.members);
        const words = text(x.text, RECAP_CHARS.prophecy);
        if (who === null || told.has(who) || words === "") return lose("recap_text");
        told.add(who);
        return [{ who, text: words }];
      })
      .slice(0, RECAP_LIMITS.prophecies);
    return events.length + lines.length + awards.length + prophecies.length === 0 ? null : { year, events, lines, awards, prophecies };
  };
  const sections: StoredSection[] = judged.map((j) => {
    const closing = isClosing(j);
    const budget = closing ? quotesLeft : quotesLeft - reserveLeft;
    const evidence = j.wanted.slice(0, Math.max(0, budget));
    drop("evidence_over_budget", j.wanted.length - evidence.length);
    const kept = new Set(evidence.map((e) => e.id));
    quotesLeft -= evidence.length;
    if (closing) reserveLeft = Math.max(0, reserveLeft - evidence.length);
    paragraphsOut += j.paragraphs.length;
    evidenceOut += evidence.length;
    const { persona: rawPersona, ...section } = j.section;
    const persona = j.aboutPerson && rawPersona ? personaOf(rawPersona, section.about, j.wanted, j.paragraphs) : null;
    return {
      ...section,
      part: parts.has(section.part) ? section.part : "",
      icon: cleanIcon(section.icon),
      title: clean(named(section.title), MAX_CHARS.title, stats, corpus, opts.members, checks),
      about: ABOUT_FIXED.has(section.about) || j.aboutPerson ? section.about : "group",
      paragraphs: sortByOrdinal(j.paragraphs).map((p, i) => ({ ...p, key: `p${i + 1}`, evidence_ids: p.evidence_ids.filter((id) => kept.has(id)) })),
      evidence,
      ...(persona === null ? {} : { persona }),
    };
  });

  // v2.8 케미 온도: null·없음(맡지 않은 응답·예전 출력)은 세지 않고, 모양(prepare가 null로 바꾼 것)·범위가 틀리면 chemistry_invalid
  const { chemistry: parsedChemistry, relationship: parsedRelationship, recap: parsedRecap, ...rest } = report;
  // v2.9 관계 카드: 칸마다 검사하고, 남은 것이 없으면 저장하지 않는다(세지 않는다)
  let relationship: StoredRelationship | null = null;
  if (parsedRelationship) {
    const r: StoredRelationship = {
      one_line: line(parsedRelationship.one_line, MAX_CHARS.relationLine),
      to_each_other: line(parsedRelationship.to_each_other, MAX_CHARS.relationText),
      inside_jokes: list(parsedRelationship.inside_jokes, MAX_CHARS.insideJoke, PERSONA_LIMITS.insideJokes),
      conflict: line(parsedRelationship.conflict, MAX_CHARS.relationText),
    };
    if ([r.one_line, r.to_each_other, r.conflict].some((t) => t !== "") || r.inside_jokes.length > 0) relationship = r;
  }
  const recap = parsedRecap ? recapOf(parsedRecap) : null;
  const rawChemistry = isRecord(raw) ? raw.chemistry : undefined;
  let chemistry: Chemistry | null = null;
  if (rawChemistry !== null && rawChemistry !== undefined) {
    if (parsedChemistry && parsedChemistry.score >= 0 && parsedChemistry.score <= 100) {
      chemistry = { score: parsedChemistry.score, line: cleanLine(named(parsedChemistry.line), MAX_CHARS.chemistryLine, stats, corpus, opts.members, checks) };
    } else drop("chemistry_invalid");
  }

  // v3.3 말버릇 반복(측정용): 남은 문단에서 가장 많이 되풀이된 짧은 구. 이름·호칭이 든 구는 세지 않는다
  const repeats = repeatedPhrases(
    sections.flatMap((x) => x.paragraphs.map((q) => q.text)),
    [...opts.members, ...Object.values(stats.nicknames ?? {}).flatMap((t) => Object.values(t).flatMap((terms) => terms.map(([term]) => term)))],
  );
  if (repeats.length > 0) checks.repeats = repeats;

  const dropped = { paragraphs: paragraphsIn - paragraphsOut, evidence: evidenceIn - evidenceOut, checks };
  if (sections.length === 0) return { status: "failed", content: null, dropped };
  const content: StoredReport = {
    ...rest,
    ...(chemistry === null ? {} : { chemistry }),
    ...(relationship === null ? {} : { relationship }),
    ...(recap === null ? {} : { recap }),
    checks,
    reading_notes: sanitizeNotes(report.reading_notes.map((n) => ({ ...n, note: named(n.note) }))),
    headline: clean(named(report.headline), MAX_CHARS.headline, stats, corpus, opts.members, checks),
    dek: clean(named(report.dek), MAX_CHARS.dek, stats, corpus, opts.members, checks),
    sections,
  };
  const partial = opts.truncated || dropped.paragraphs / paragraphsIn >= PARTIAL_DROP_RATIO;
  return { status: partial ? "partial" : "done", content, dropped };
}
