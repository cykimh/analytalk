// 재미 순위(v4.2, 2026-12-22 사용자: "좀 더 재밌는 랭킹이나 지표 있으면 좋겠는데 베스트 커플이런거"). 연말결산(lib/recap/fun)이 쓴다. AI 비용 없음.
// 이름·횟수·날짜만 남기고 대화 글은 하나도 남기지 않는다(말 영수증도 아래 정해진 말의 횟수뿐이다).
// 답장 = 바로 앞 메시지가 다른 사람 것이고 REPLY_PAIR_MS(10분) 안. 단짝 지도(pairs.ts)와 같은 뜻이고, 여기서는 사람 수 상한 없이 모두 센다
import type { ChatMessage } from "@/lib/parse/parse";
import { REPLY_PAIR_MS, type ReplyPairs } from "./pairs";

/** 말 영수증에 찍는 말: [키, 글 하나에 들어 있나]. 글마다 한 번만 센다. 화면의 이름은 lib/recap/fun의 PHRASE_LABEL */
export const PHRASES = {
  hungry: /배고[파프픈팠플]/,
  sleepy: /졸[려리린립]|졸음/,
  tired: /피곤/,
  offwork: /퇴근/,
  work: /출근/,
  home: /집에?\s*가고\s*싶/,
  drink: /(?<![가-힣])술(?![래수술])|소주|맥주|막걸리/,
  chicken: /치킨|치맥/,
  diet: /다이어트/,
  gym: /운동(?!화)|헬스/,
  wow: /대박/,
  crazy: /미쳤|미친/,
  agree: /ㅇㅈ|인정/,
  money: /주식|코인|로또/,
  meet: /언제\s*(?:한\s*번\s*)?(?:봐|보[자냐지]|볼|만나)/,
  birthday: /생일\s*축하|생축/,
  sorry: /미안|죄송/,
  thanks: /고마[워웠운]|고맙|감사/,
  love: /사랑[해한행]/,
} as const satisfies Record<string, RegExp>;
export type PhraseKey = keyof typeof PHRASES;
export const PHRASE_KEYS = Object.keys(PHRASES) as PhraseKey[];

export const FUN_RULES = {
  /** 저장하는 커플 순위 */
  pairs: 5,
  /** 은근 케미: 서로 답장 합계 하한과, 말수로 어림한 횟수의 몇 배 이상이어야 하는지 */
  hiddenMin: 30,
  hiddenTimes: 1.2,
  /** 사랑의 작대기: 그 상대에게 답한 횟수 하한과, 그 사람이 한 답장에서 차지하는 비율 하한(몇 번뿐인 우연을 거른다) */
  arrowMin: 10,
  arrowShare: 0.03,
  /** 새벽 커플: 새벽 답장 하한 */
  nightMin: 10,
  /** 사람 가리는 칼답(v4.4): 상대마다 답장 하한(몇 번뿐인 우연을 거른다) */
  paceMin: 50,
} as const;

/** 두 사람(이름 순)과 서로 답장한 횟수 */
export interface PairCount {
  a: string;
  b: string;
  n: number;
}

export interface Arrow {
  to: string;
  n: number;
  times: number;
}

/** 한 상대에게 답한 빠르기: 답장 간격의 평균(초)과 답한 횟수 */
export interface PaceTo {
  to: string;
  sec: number;
  n: number;
}

export interface FunStats {
  /** 서로 답장이 많은 두 사람(많은 순). days = 답장을 주고받은 날 수, hour = 가장 많이 주고받은 시각(0~23) */
  pairs: (PairCount & { days: number; hour: number })[];
  /** 서로 답장 중 자정~새벽 5시 비율이 가장 높은 두 사람. n = 새벽 답장, of = 둘의 답장 모두 */
  nightPair: (PairCount & { of: number }) | null;
  /** 두 사람의 말수로 어림한 것보다 유독 서로에게 많이 답한 두 사람. times = 어림의 몇 배 */
  hiddenPair: (PairCount & { times: number }) | null;
  /** 사람마다 유독 자주 답한 상대. 많이 말한 사람에게 답이 몰리는 것은 빼고 본다: 말수로 어림한 횟수의 times배(n번) */
  arrows: Record<string, Arrow>;
  /** 다른 사람이 끼지 않고 10분 넘게 쉬지 않고 둘이 가장 오래 주고받은 기록. turns = 말한 사람이 바뀐 횟수 */
  rally: { a: string; b: string; turns: number; minutes: number; date: string } | null;
  /** 사람마다 10분 안에 답이 온 말차례 수와, 그 첫 답에 ㅋㅋ·ㅎㅎ가 든 수. 웃기만 한 차례(ㅋㅋㅋ)는 세지 않는다 */
  laughs: Record<string, { turns: number; hits: number }>;
  /** 혼자 10분 안에 이어 보낸 글의 최대 수 */
  solo: Record<string, number>;
  /** 하루(새벽 5시부터)의 첫 메시지를 보낸 날 수 */
  firsts: Record<string, number>;
  /** 메시지를 보낸 날 수 */
  days: Record<string, number>;
  /** ㅠㅠ·ㅜㅜ가 든 글 수 */
  cries: Record<string, number>;
  /** 정해진 말마다: [키, 글 수, 가장 많이 쓴 사람(없으면 null), 그 사람의 글 수] */
  phrases: [key: PhraseKey, n: number, who: string | null, whoN: number][];
  /**
   * v4.4 사람 가리는 칼답: 사람마다 가장 빨리 답한 상대와 가장 늦게 답한 상대. 견줄 상대가 둘은 있어야 넣는다. v4.4 전에 만든 대화에는 없다.
   * 카톡 파일의 시각은 분까지라 중앙값은 0분·1분뿐이다. 평균은 분으로 잘린 시각으로도 한쪽으로 치우치지 않아 초로 어림할 수 있다
   */
  pace?: Record<string, { fast: PaceTo; slow: PaceTo }>;
}

const HOUR_MS = 3_600_000;
const KST = 9 * HOUR_MS;
const DAY_MS = 24 * HOUR_MS;
const LAUGH = /ㅋ{2,}|ㅎ{2,}/;
const LAUGH_ONLY = /^[ㅋㅎㅠㅜ\s!?.~^]+$/;
const CRY = /[ㅠㅜ]{2,}/;
const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const round1 = (v: number) => Math.round(v * 10) / 10;

/** 순서쌍 횟수(got[A][B] = B가 A에게 답한 횟수, 단짝 지도와 같은 모양)에서 커플 순위·은근 케미·작대기. 예전 통계의 replyPairs로도 센다 */
export function pairFun(got: ReplyPairs): { pairs: PairCount[]; hiddenPair: FunStats["hiddenPair"]; arrows: FunStats["arrows"] } {
  const sum = new Map<string, PairCount>();
  const received: Record<string, number> = {};
  const gave: Record<string, Record<string, number>> = {};
  const replies: Record<string, number> = {};
  let all = 0;
  for (const [to, row] of Object.entries(got)) {
    for (const [from, n] of Object.entries(row)) {
      const [a, b] = from < to ? [from, to] : [to, from];
      const key = `${a}\u0000${b}`;
      const cur = sum.get(key) ?? { a, b, n: 0 };
      cur.n += n;
      sum.set(key, cur);
      received[to] = (received[to] ?? 0) + n;
      (gave[from] ??= {})[to] = n;
      replies[from] = (replies[from] ?? 0) + n;
      all += n;
    }
  }
  // 말수로 어림한 횟수: 답한 사람의 답장이 (자기를 뺀) 다른 사람들이 받은 답장 비율대로 갔다면
  const expected = (from: string, to: string) => {
    const others = all - (received[from] ?? 0);
    return others > 0 ? ((replies[from] ?? 0) * (received[to] ?? 0)) / others : 0;
  };
  const pairs = [...sum.values()].sort((p, q) => q.n - p.n || byName(p.a, q.a) || byName(p.b, q.b));
  const hidden = pairs
    .slice(1)
    .filter((p) => p.n >= FUN_RULES.hiddenMin)
    .map((p) => ({ ...p, times: round1(p.n / (expected(p.a, p.b) + expected(p.b, p.a))) }))
    .filter((p) => p.times >= FUN_RULES.hiddenTimes)
    .sort((p, q) => q.times - p.times)[0];
  const arrows: FunStats["arrows"] = {};
  for (const [from, row] of Object.entries(gave)) {
    const min = Math.max(FUN_RULES.arrowMin, replies[from] * FUN_RULES.arrowShare);
    const top = Object.entries(row)
      .filter(([, n]) => n >= min)
      .map(([to, n]) => ({ to, n, times: n / expected(from, to) }))
      .sort((x, y) => y.times - x.times || byName(x.to, y.to))[0];
    if (top) arrows[from] = { ...top, times: round1(top.times) };
  }
  return { pairs, hiddenPair: hidden ?? null, arrows };
}

interface PairAcc {
  n: number;
  night: number;
  days: Set<number>;
  hours: number[];
}
interface Rally {
  a: string;
  b: string;
  turns: number;
  from: number;
  to: number;
}
const pairKey = (a: string, b: string) => (a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`);

/** 시각 순으로 정렬한, 보낸 사람이 있는 메시지에서 센다 */
export function computeFun(msgs: readonly (Pick<ChatMessage, "ts" | "kind" | "text"> & { sender: string })[]): FunStats {
  const details = new Map<string, PairAcc>();
  /** 답을 받은 사람 → 답한 사람 → 횟수(replyPairs와 같은 방향) */
  const got: ReplyPairs = {};
  const laughs: FunStats["laughs"] = {};
  const solo: Record<string, number> = {};
  const firsts: Record<string, number> = {};
  const cries: Record<string, number> = {};
  /** 답한 사람 → 답을 받은 사람 → [간격의 합(ms), 횟수] */
  const waits = new Map<string, Map<string, [number, number]>>();
  const seen: Record<string, Set<number>> = {};
  const phrases = PHRASE_KEYS.map((key) => ({ key, re: PHRASES[key] as RegExp, n: 0, by: new Map<string, number>() }));

  let rally = null as Rally | null;
  let bestRally = null as Rally | null;
  let run = 0;
  let morning = -Infinity;

  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    const who = m.sender;
    const prev = i > 0 ? msgs[i - 1] : null;
    const near = prev !== null && m.ts - prev.ts < REPLY_PAIR_MS;
    const day = Math.floor((m.ts + KST) / DAY_MS);
    const hour = Math.floor(((m.ts + KST) % DAY_MS) / HOUR_MS);
    const text = m.kind === "text" ? m.text : "";
    laughs[who] ??= { turns: 0, hits: 0 };
    solo[who] ??= 0;
    firsts[who] ??= 0;
    cries[who] ??= 0;
    (seen[who] ??= new Set()).add(day);

    const wake = Math.floor((m.ts + KST - 5 * HOUR_MS) / DAY_MS);
    if (wake > morning) {
      morning = wake;
      firsts[who]++;
    }

    run = near && prev!.sender === who ? run : 0;
    if (m.kind === "text") solo[who] = Math.max(solo[who], ++run);
    if (text && CRY.test(text)) cries[who]++;
    if (text) {
      for (const p of phrases) {
        if (!p.re.test(text)) continue;
        p.n++;
        p.by.set(who, (p.by.get(who) ?? 0) + 1);
      }
    }

    if (!near) rally = null;
    if (!near || prev!.sender === who) continue;

    // 여기부터는 바로 앞 사람에게 10분 안에 답한 메시지
    const to = prev!.sender;
    const row = (got[to] ??= {});
    row[who] = (row[who] ?? 0) + 1;
    const wait = waits.get(who) ?? new Map<string, [number, number]>();
    waits.set(who, wait);
    const [ms, times] = wait.get(to) ?? [0, 0];
    wait.set(to, [ms + m.ts - prev!.ts, times + 1]);
    const key = pairKey(who, to);
    let p = details.get(key);
    if (!p) details.set(key, (p = { n: 0, night: 0, days: new Set(), hours: new Array<number>(24).fill(0) }));
    p.n++;
    p.days.add(day);
    p.hours[hour]++;
    if (hour < 5) p.night++;

    if (rally && pairKey(rally.a, rally.b) === key) rally = { ...rally, turns: rally.turns + 1, to: m.ts };
    else rally = { a: to, b: who, turns: 1, from: prev!.ts, to: m.ts };
    if (!bestRally || rally.turns > bestRally.turns) bestRally = rally;

    if (!(prev!.kind === "text" && LAUGH_ONLY.test(prev!.text))) {
      laughs[to].turns++;
      if (LAUGH.test(text)) laughs[to].hits++;
    }
  }

  const { pairs, hiddenPair, arrows } = pairFun(got);
  const of = (p: PairCount) => details.get(pairKey(p.a, p.b))!;
  const pace: NonNullable<FunStats["pace"]> = {};
  for (const [who, row] of waits) {
    const all = [...row]
      .filter(([, [, n]]) => n >= FUN_RULES.paceMin)
      .map(([to, [ms, n]]) => ({ to, sec: Math.round(ms / n / 1000), n }))
      .sort((x, y) => x.sec - y.sec || byName(x.to, y.to));
    if (all.length > 1) pace[who] = { fast: all[0], slow: all[all.length - 1] };
  }
  const night = pairs
    .map((p) => ({ a: p.a, b: p.b, n: of(p).night, of: p.n }))
    .filter((p) => p.n >= FUN_RULES.nightMin)
    .sort((p, q) => q.n / q.of - p.n / p.of)[0];

  return {
    pairs: pairs.slice(0, FUN_RULES.pairs).map((p) => ({ ...p, days: of(p).days.size, hour: of(p).hours.indexOf(Math.max(...of(p).hours)) })),
    nightPair: night ?? null,
    hiddenPair,
    arrows,
    rally: bestRally && {
      a: bestRally.a,
      b: bestRally.b,
      turns: bestRally.turns,
      minutes: Math.round((bestRally.to - bestRally.from) / 60_000),
      date: new Date(bestRally.from + KST).toISOString().slice(0, 10),
    },
    laughs,
    solo,
    firsts,
    days: Object.fromEntries(Object.entries(seen).map(([who, set]) => [who, set.size])),
    cries,
    phrases: phrases.map((p) => {
      const top = [...p.by].sort((x, y) => y[1] - x[1] || byName(x[0], y[0]))[0];
      return [p.key, p.n, top?.[0] ?? null, top?.[1] ?? 0];
    }),
    pace,
  };
}
