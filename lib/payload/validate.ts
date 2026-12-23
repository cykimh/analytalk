// 서버가 받은 페이로드를 다시 검사한다(PRD 4장: 줄 형식, 크기, 가리기 누락). DOM 없이 브라우저·node 공용.
// 오류 문구에는 본문·이름·키 값을 싣지 않는다. 응답이나 로그에 남을 수 있어서다.
import { z } from "zod";
import { MAX_PAYLOAD_BYTES, MAX_RECAP_BYTES, TOP_WORDS } from "@/lib/config";
import { PICKABLE_TONES } from "@/lib/llm/concepts";
import type { ChatStats } from "@/lib/stats/compute";
import { FUN_RULES, PHRASE_KEYS } from "@/lib/stats/fun";
import { KEYWORD_RULES } from "@/lib/stats/keywords";
import { NICKNAME_RULES } from "@/lib/stats/nicknames";
import { WORD_MAX_CHARS } from "@/lib/stats/words";
import { bundleSize, memberCodes, type Payload, readBlock } from "./build";
import { maskPII } from "./mask";
import { checkDisplayName } from "./names";

const MONTH = /^\d{4}-\d{2}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ISO_KST = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00$/;

const count = z.number().int().nonnegative();
const byPerson = z.record(z.string(), z.number());
const byPersonNullable = z.record(z.string(), z.number().nullable());
const metric = z.enum(["replySpeed", "questionRate", "avgLen", "count"]);
/** v2.9 자주 쓰는 단어: 한글 음절·영어 소문자만(숫자·기호가 없어 가릴 것이 들어올 수 없다) */
const WORD = new RegExp(`^(?:[가-힣]{2,${WORD_MAX_CHARS}}|[a-z]{2,${WORD_MAX_CHARS}})$`);

const style = z.record(z.string(), z.strictObject({ texts: count, chars: count, long: count, short: count }));
const media = z.record(z.string(), z.strictObject({ photo: z.number(), emoticon: z.number(), link: z.number() }));
const replyPairs = z.record(z.string(), z.record(z.string(), count));
const counts = z.record(z.string(), count);
const hourHistogram = z.array(z.number()).length(24);
const pairCount = { a: z.string(), b: z.string(), n: count };

const paceTo = z.strictObject({ to: z.string(), sec: count, n: count });
/** v4.2 재미 순위(lib/stats/fun). 이름·횟수·날짜와 정해진 말의 키뿐이다 */
const funSchema = z.strictObject({
  pairs: z.array(z.strictObject({ ...pairCount, days: count, hour: count.max(23) })).max(FUN_RULES.pairs),
  nightPair: z.strictObject({ ...pairCount, of: count }).nullable(),
  hiddenPair: z.strictObject({ ...pairCount, times: z.number().nonnegative() }).nullable(),
  arrows: z.record(z.string(), z.strictObject({ to: z.string(), n: count, times: z.number().nonnegative() })),
  rally: z.strictObject({ a: z.string(), b: z.string(), turns: count, minutes: count, date: z.string().regex(DAY) }).nullable(),
  laughs: z.record(z.string(), z.strictObject({ turns: count, hits: count })),
  solo: counts,
  firsts: counts,
  days: counts,
  cries: counts,
  phrases: z.array(z.tuple([z.enum(PHRASE_KEYS), count, z.string().nullable(), count])).max(PHRASE_KEYS.length),
  // v4.4. 이 브라우저에 남은 예전 페이로드에는 없다
  pace: z.record(z.string(), z.strictObject({ fast: paceTo, slow: paceTo })).optional(),
});

const statsSchema = z.strictObject({
  total: count,
  byPerson,
  share: byPerson,
  initiations: byPerson,
  closings: byPerson,
  replyReceivedRate: byPerson,
  replyMedianMs: byPersonNullable,
  replyP75Ms: byPersonNullable,
  monthly: z.record(
    z.string().regex(MONTH),
    z.strictObject({
      count: byPerson,
      replyMedianMs: byPersonNullable,
      replyP75Ms: byPersonNullable,
      questionRate: byPersonNullable,
      avgLen: byPersonNullable,
    }),
  ),
  hourHistogram,
  weekdayHistogram: z.array(z.number()).length(7),
  nightRatio: z.number(),
  dailyCounts: z.record(z.string().regex(DAY), z.number()),
  longestStreakDays: z.number(),
  busiestDay: z.strictObject({ date: z.string().regex(DAY), count: z.number() }).nullable(),
  laughLength: z.record(z.string(), z.array(z.number()).length(11)),
  // v2.8: ㅋ 글자 수(화면 전용). 이 브라우저에 남은 예전 페이로드([다시 쓰기])에는 없다
  laughChars: z.record(z.string(), count).optional(),
  // v2.9 화면 전용 통계(통계 카드·읽씹 리포트·대화 버릇·자주 쓰는 단어). 예전 페이로드에는 없다
  nightByPerson: z.record(z.string(), count).optional(),
  replyMedianAll: z.number().nonnegative().nullable().optional(),
  style: style.optional(),
  habits: z
    .record(
      z.string(),
      z.strictObject({ exclaim: count, question: count, tilde: count, ellipsis: count, emoji: count, jamo: count, english: count, link: count }),
    )
    .optional(),
  unanswered: z
    .record(z.string(), z.strictObject({ turns: count, ignored: count, maxWaitMs: z.number().nonnegative().nullable(), maxStreak: count }))
    .optional(),
  topWords: z.record(z.string(), z.array(z.tuple([z.string().regex(WORD), count.min(1)])).max(TOP_WORDS)).optional(),
  // v3.3 화면 전용: 호칭 지도·단짝 지도·월별 키워드. 호칭·키워드는 단어와 같은 모양만(숫자·기호가 없다). 예전 페이로드에는 없다
  nicknames: z.record(z.string(), z.record(z.string(), z.array(z.tuple([z.string().regex(WORD), count.min(1)])).max(NICKNAME_RULES.maxTerms))).optional(),
  called: z.record(z.string(), count).optional(),
  replyPairs: replyPairs.optional(),
  monthKeywords: z.array(z.strictObject({ month: z.string().regex(MONTH), word: z.string().regex(WORD), count: count.min(1) })).max(KEYWORD_RULES.maxMonths).optional(),
  // v4.0 한 해만 고른 리포트의 대화 전체 첫·마지막 날짜(결산 화면용)
  wholeSpan: z.strictObject({ start: z.string().regex(DAY), end: z.string().regex(DAY) }).optional(),
  questionRate: byPerson,
  media,
  addressTerms: z.record(z.string(), z.record(z.string(), z.number())),
  // v4.2 연말결산 화면 전용: 재미 순위(여기)와 여러 해 대화에서 결산할 해만 센 통계(맨 끝). 자리는 computeStats·statsOf가 넣는 순서 그대로다(같은 내용이면 해시가 같게)
  fun: funSchema.optional(),
  crossed: z.array(
    z.strictObject({
      month: z.string().regex(MONTH),
      person: z.string(),
      up: metric,
      down: metric,
      upPct: z.number(),
      downPct: z.number(),
    }),
  ),
  yearOnly: z
    .strictObject({
      year: z.number().int().min(2010).max(2100),
      byPerson,
      initiations: byPerson,
      closings: byPerson,
      replyMedianMs: byPersonNullable,
      replyMedianAll: z.number().nonnegative().nullable().optional(),
      hourHistogram,
      laughChars: counts.optional(),
      nightByPerson: counts.optional(),
      style: style.optional(),
      called: counts.optional(),
      replyPairs: replyPairs.optional(),
      questionRate: byPerson,
      media,
      fun: funSchema.optional(),
    })
    .optional(),
}) satisfies z.ZodType<ChatStats>;

/** v4.3 결산만 저장할 때(lib/recap/only): 대화에서 나온 말이 들어가는 칸은 아예 받지 않는다 */
const recapStatsSchema = statsSchema
  .omit({ habits: true, unanswered: true, topWords: true, nicknames: true, monthKeywords: true, wholeSpan: true })
  .extend({ addressTerms: z.strictObject({}) }) satisfies z.ZodType<ChatStats>;

const payloadSchema = z.strictObject({
  v: z.literal(2),
  concept: z.enum(["group", "couple"]),
  kind: z.enum(["pair", "group", "work"]),
  // v2.3: 고를 수 있는 말투만 받는다. 예전 말투 record는 400(구조 오류)
  tone: z.enum(PICKABLE_TONES),
  members: z.array(z.string()).min(2),
  period: z.strictObject({ start: z.string().regex(DAY), end: z.string().regex(DAY) }),
  chatStart: z.string().regex(DAY).optional(),
  recapYear: z.number().int().min(2010).max(2100).optional(),
  cutoffAt: z.string().regex(ISO_KST),
  msgTotal: count,
  msgSent: count.min(1),
  stats: statsSchema,
  anchors: z.string(),
  transcript: z.string(),
  maskCounts: z.partialRecord(z.enum(["phone", "email", "account", "rrn", "url", "password"]), count),
}) satisfies z.ZodType<Payload>;

/** 컨셉마다 고를 수 있는 방 종류. work(직장·팀)는 아직 컨셉이 없다 */
const CONCEPT_KIND: Record<Payload["concept"], Payload["kind"]> = { couple: "pair", group: "group" };

/** 재미 순위에서 사람 이름이 들어가는 모든 자리 */
function funPeople(f: ChatStats["fun"]): string[] {
  if (!f) return [];
  const pairs = [...f.pairs, f.nightPair, f.hiddenPair, f.rally].flatMap((p) => (p ? [p.a, p.b] : []));
  const maps = [f.arrows, f.laughs, f.solo, f.firsts, f.days, f.cries].flatMap((m) => Object.keys(m));
  const pace = Object.entries(f.pace ?? {}).flatMap(([who, x]) => [who, x.fast.to, x.slow.to]);
  return [...pairs, ...maps, ...Object.values(f.arrows).map((x) => x.to), ...f.phrases.flatMap(([, , who]) => (who === null ? [] : [who])), ...pace];
}

/** 결산할 해만 센 통계에서 사람 이름이 들어가는 모든 자리 */
function yearPeople(y: ChatStats["yearOnly"]): string[] {
  if (!y) return [];
  const maps = [y.byPerson, y.initiations, y.closings, y.replyMedianMs, y.laughChars ?? {}, y.nightByPerson ?? {}, y.style ?? {}, y.called ?? {}, y.replyPairs ?? {}, y.questionRate, y.media];
  return [...[...maps, ...Object.values(y.replyPairs ?? {})].flatMap((m) => Object.keys(m)), ...funPeople(y.fun)];
}

/** stats에서 사람 이름이 들어가는 모든 자리. ChatStats에 사람 단위 맵을 더하면 여기에도 더한다 */
function statsPeople(s: ChatStats): string[] {
  const maps = [
    s.byPerson,
    s.share,
    s.initiations,
    s.closings,
    s.replyReceivedRate,
    s.replyMedianMs,
    s.replyP75Ms,
    s.laughLength,
    s.laughChars ?? {},
    s.nightByPerson ?? {},
    s.style ?? {},
    s.habits ?? {},
    s.unanswered ?? {},
    s.topWords ?? {},
    s.called ?? {},
    s.replyPairs ?? {},
    ...Object.values(s.replyPairs ?? {}),
    s.nicknames ?? {},
    ...Object.values(s.nicknames ?? {}),
    s.questionRate,
    s.media,
    s.addressTerms,
    ...Object.values(s.monthly).flatMap((m) => [m.count, m.replyMedianMs, m.replyP75Ms, m.questionRate, m.avgLen]),
  ];
  return [...maps.flatMap((m) => Object.keys(m)), ...s.crossed.map((c) => c.person), ...funPeople(s.fun), ...yearPeople(s.yearOnly)];
}

function fail(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

/** zod 오류를 문구로. 세 번째 마디부터는 사람 이름·날짜 같은 키라서 싣지 않는다 */
const structureError = (error: z.ZodError) => {
  const [issue] = error.issues;
  return `구조: ${issue.path.slice(0, 2).map(String).join(".") || "(전체)"} ${issue.code}`;
};

/**
 * v4.3 결산만 만들 때 서버가 받은 통계를 다시 검사한다: 크기(1MB)·구조(말이 든 칸 없음)·이름 형식·사람 키.
 * 결산을 낼 수 있는지는 부르는 쪽이 buildRecap으로 본다
 */
export function validateRecapStats(raw: unknown): { ok: true; stats: ChatStats } | { ok: false; error: string } {
  const parsed = recapStatsSchema.safeParse(raw);
  if (!parsed.success) return fail(structureError(parsed.error));
  const stats = parsed.data;
  if (new TextEncoder().encode(JSON.stringify(stats)).length > MAX_RECAP_BYTES) return fail("크기 초과");
  const members = new Set(Object.keys(stats.byPerson));
  if ([...members].some((n) => checkDisplayName(n) !== null)) return fail("이름 형식");
  if (statsPeople(stats).some((n) => !members.has(n))) return fail("byPerson 밖의 stats 키");
  return { ok: true, stats };
}

/**
 * 크기(4MB)·구조(zod, v2·tone·members 2명 이상·me 없음)·꺾쇠 괄호·concept와 kind·members 이름·줄 형식·
 * 날짜 헤더(메시지 줄 앞에 있어야 한다)·msg_id 순서·묶음 칸 수·기호(범례 안)·가리기 누락·msgSent·stats의 사람 키를 차례로 본다. msg_id는 anchors에서 transcript까지 이어서 커지기만 해야 하고
 * (v2.7 묶음 줄 `m<id>+<k>`는 id + k까지 덮으므로 다음 줄은 그 뒤), transcript에는 메시지가 1개 이상 있어야 한다. msgSent는 줄들이 덮는 메시지 수다
 */
export function validatePayload(raw: unknown): { ok: true; payload: Payload } | { ok: false; error: string } {
  let json: string | undefined;
  try {
    json = JSON.stringify(raw);
  } catch {
    return fail("구조: JSON으로 바꿀 수 없다");
  }
  if (json === undefined) return fail("구조: 값이 없다");
  if (new TextEncoder().encode(json).length > MAX_PAYLOAD_BYTES) return fail("크기 초과");

  const parsed = payloadSchema.safeParse(raw);
  if (!parsed.success) return fail(structureError(parsed.error));
  const p = parsed.data;

  // 프롬프트의 <stats>·<conversation> 태그를 닫거나 열 수 없게 한다
  if (/[<>]/.test(json)) return fail("꺾쇠 괄호가 있다");
  if (CONCEPT_KIND[p.concept] !== p.kind) return fail("concept·kind 불일치");
  // 대화 전체 첫 날은 분석 기간 시작보다 앞이어야 한다(같거나 뒤면 자른 기간이 아니다)
  if (p.chatStart !== undefined && p.chatStart >= p.period.start) return fail("chatStart가 기간 시작보다 앞이 아니다");
  // v4.0 연말결산은 그해 안의 대화만이다
  if (p.recapYear !== undefined && [p.period.start, p.period.end].some((d) => d.slice(0, 4) !== String(p.recapYear))) return fail("recapYear가 기간과 다르다");
  // v4.2 결산할 해만 센 통계는 여러 해가 든 대화에만 있고, 그해는 분석 기간 안이다
  const only = p.stats.yearOnly;
  if (only && (p.recapYear !== undefined || String(only.year) < p.period.start.slice(0, 4) || String(only.year) > p.period.end.slice(0, 4))) return fail("yearOnly가 기간과 다르다");
  const whole = p.stats.wholeSpan;
  if (whole && (p.recapYear === undefined || whole.start > p.period.start || whole.end < p.period.end)) return fail("wholeSpan이 기간을 담지 않는다");

  const members = new Set(p.members);
  if (members.size !== p.members.length || p.members.some((n) => checkDisplayName(n) !== null)) {
    return fail("members 이름 형식");
  }
  const codes = new Set(memberCodes(p.members));

  let prevId = -1;
  let sent = 0;
  for (const [name, block] of [
    ["anchors", p.anchors],
    ["transcript", p.transcript],
  ] as const) {
    const lines = readBlock(block);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const at = `${name} ${i + 1}번째 줄`;
      if (line.type === "bad") return fail(`줄 형식: ${at}`);
      if (line.type === "header") continue;
      if (line.header === null) return fail(`날짜 헤더: ${at}`);
      if (line.id <= prevId) return fail(`msg_id 순서: ${at}`);
      // v2.7 묶음 줄(m<id>+<k>)은 id부터 id + k까지 덮는다. 칸 수(접은 칸은 ×n만큼)가 k + 1이어야 한다
      if (line.more > 0 && bundleSize(line.body) !== line.more + 1) return fail(`묶음 칸 수: ${at}`);
      prevId = line.id + line.more;
      if (!codes.has(line.code)) return fail(`범례 밖의 기호: ${at}`);
      if (maskPII(line.body).text !== line.body) return fail(`가리기 누락: ${at}`);
      if (name === "transcript") sent += line.more + 1;
    }
  }
  if (sent !== p.msgSent) return fail("msgSent가 transcript 메시지 수와 다르다");

  if (statsPeople(p.stats).some((n) => !members.has(n))) return fail("members 밖의 stats 키");
  return { ok: true, payload: p };
}
