// 호칭 지도(v3.3): 보낸 사람마다 다른 멤버를 부르는 말(별명·애칭·'형' 붙은 이름)을 통계로 찾는다. AI 비용 없음. 브라우저 Worker의 computeStats가 쓰는 순수 함수다.
// 후보 = 그 사람이 쓴 단어(words.ts의 센 결과, 조사는 이미 뗐다) 중 NICKNAME_RULES.minCount번 이상 쓴 것(@멘션은 minMentions번).
// 단어의 뒤 호칭(형·오빠·님 …)을 뗀 꼴을 멤버 이름 꼴(nameForms)과 짝짓는다. 짝짓기 규칙은 모두 '이름이 변한 흔한 모양'만 받는다(오탐을 줄이려고 일부러 좁다):
//   exact  같은 꼴(찬희, 으리형 → 으리)           N1 같은 글자 수에 받침·초성 계열·모음이 거의 같음(밈수 → 민수)
//   N2 받침이 다음 글자로 넘어간 애칭(차니·짜니 → 찬희, 미누 → 민수)   N3 끝 글자(받침 있음) + 이(엽이 → 창엽)
//   N4 이름이 끝에 붙은 긴 말(클밍정찬희 → 찬희, 앞이 세 글자 이상)
// 퍼지 짝짓기(N1~N3)는 부르는 증거가 있을 때만 인정한다: 같은 보낸 사람이 그 꼴을 야·아·형·오빠·누나·언니·님·쌤과 같이 쓰거나 @멘션으로 쓴 적이 있어야 한다(N4는 이름이 통째로 들어 있어 증거가 필요 없다).
// 흔한 낱말·흔한 다른 이름 꼴·흔한 한 글자 명사(형이·일이)는 증거가 있어도 막는다. 분석에서 뺀 멤버의 이름 꼴은 미끼 후보로 같이 견준다:
// 1위가 뺀 멤버이거나 뺀 멤버와 비용 차가 AMBIGUOUS_GAP 미만이면 그 말은 어디에도 남기지 않는다.
// 두 멤버에 비슷하면(비용 차이가 AMBIGUOUS_GAP 미만) 버린다. 보낸 사람 자신·분석에서 뺀 멤버는 처음부터 없다(대상은 stats의 멤버 키뿐,
// 단어는 이미 뺀 멤버 이름을 거른 것).
// 결과: nicknames(보낸 사람 → 대상 → [호칭, 횟수]), called(대상 → 불린 횟수: 호칭 + 이름을 그대로 쓴 것), words(호칭·이름으로 잡힌 단어 — 단어 목록·월별 키워드에서 뺀다)
import { nameForms } from "@/lib/payload/names";

export const NICKNAME_RULES = {
  /** 호칭 후보: 보낸 사람이 그 단어를 쓴 횟수 하한 */
  minCount: 5,
  /** @멘션으로 쓴 횟수 하한(이 이상이면 minCount 미만이어도 후보) */
  minMentions: 3,
  /** 받침·초성 계열·모음 차이의 비용 합이 이 이하일 때만 N1로 인정 */
  maxCost: 0.6,
  /** 두 멤버의 비용 차이가 이 미만이면 애매해서 버린다 */
  ambiguousGap: 0.25,
  /** 호칭 앞 글자 수 하한(클밍정 + 찬희) */
  minPrefix: 3,
  /** 저장: 보낸 사람마다 대상 수·대상마다 호칭 수 */
  maxTargets: 6,
  maxTerms: 3,
} as const;

/** 이름 뒤에 붙으면 '부르는 말'이 되는 호칭(긴 것부터) */
const HONORIFICS = ["이형", "형님", "누나", "언니", "오빠", "선배", "형", "님", "씨", "쌤"];
/** 이름 뒤에 붙는 조사·애칭 꼬리. 떼어도 이름을 그대로 쓴 것으로 센다(호칭이 아니다) */
const PLAIN_TAILS = ["아", "야", "이", "가"];
/** 이름과 모양이 닮았을 뿐인 흔한 말 */
const COMMON = new Set([
  "미니", "하니", "아니", "어니", "이니", "다니", "가니", "그니", "저니", "사니", "보니", "아이", "하나", "나나",
  // 흔한 낱말
  "현지", "수지", "유지", "미수", "소리", "정미", "지금", "시기", "소지", "주소", "고수", "보수", "도수",
  // 흔한 다른 이름 꼴(멤버와 한두 소리만 다른 다른 사람)
  "지영", "서영", "유나", "윤지", "은지", "예지", "지은", "소영", "수영", "지연", "지현", "혜진", "하은", "서윤",
]);
/** N3(끝 글자 + 이)에서 끝 글자가 이것이면 말(형이·일이·정이·운이)이지 별명이 아니다. 받침 있는 흔한 한 글자 명사 */
const COMMON_ONE_SYLLABLE = new Set(
  [..."형일정진운결선산강남돈말길집잠맛물밥힘꿈몸맘빛복눈손발팔밤낮빚뜻값삶숨땀짐꽃옷살술벌탈일국문답돌들솜곰판약장감방상공봄춤환흥몫꼴멋참안"],
);
/** 뒤에 붙어 부르는 증거가 되는 호칭 */
const EVIDENCE_TAILS = new Set(["아", "야"]);

const SYL_BASE = 0xac00;
const parts = (c: string) => {
  const n = c.charCodeAt(0) - SYL_BASE;
  return { init: Math.floor(n / 588), vowel: Math.floor((n % 588) / 28), final: n % 28 };
};
// 초성 계열: ㄱㄲㅋ · ㄷㄸㅌ · ㅂㅃㅍ · ㅅㅆ · ㅈㅉㅊ (초성 번호)
const INIT_FAMILY: Record<number, number> = { 0: 0, 1: 0, 15: 0, 3: 1, 4: 1, 16: 1, 7: 2, 8: 2, 17: 2, 9: 3, 10: 3, 12: 4, 13: 4, 14: 4 };
const familyOf = (init: number) => INIT_FAMILY[init] ?? 100 + init;
const NASAL_FINALS = new Set([4, 16, 21]); // ㄴ ㅁ ㅇ
// 받침이 다음 글자 초성으로 넘어갈 때(연음): 받침 번호 → 초성 번호 (ㄴ ㄹ ㅁ)
const FINAL_TO_INIT: Record<number, number> = { 4: 2, 8: 5, 16: 6 };
const V_I = 20; // ㅣ

/** 두 글자의 비용: 초성(같은 계열 0.3, 다르면 1) + 모음(다르면 1) + 받침(없음↔있음 0.5, 콧소리끼리 0.3, 다르면 1) */
function sylCost(a: string, b: string): number {
  const x = parts(a);
  const y = parts(b);
  let cost = 0;
  if (x.init !== y.init) cost += familyOf(x.init) === familyOf(y.init) ? 0.3 : 1;
  if (x.vowel !== y.vowel) cost += 1;
  if (x.final !== y.final) {
    if (x.final === 0 || y.final === 0) cost += 0.5;
    else cost += NASAL_FINALS.has(x.final) && NASAL_FINALS.has(y.final) ? 0.3 : 1;
  }
  return cost;
}

const isHangul = (s: string) => /^[가-힣]+$/.test(s);

/** 단어 b가 이름 꼴 f와 얼마나 닮았나: 비용(작을수록 닮음)과 부르는 증거가 필요한지(N4만 불필요). 안 닮으면 null */
function fuzzyCost(b: string, f: string): { cost: number; needsEvidence: boolean } | null {
  if (!isHangul(b) || !isHangul(f) || COMMON.has(b)) return null;
  const bs = [...b];
  const fs = [...f];
  // N4: 이름이 끝에 붙은 긴 말
  if (bs.length >= fs.length + NICKNAME_RULES.minPrefix && b.endsWith(f)) return { cost: 0.4, needsEvidence: false };
  const withEvidence = (cost: number | null) => (cost === null ? null : { cost, needsEvidence: true });
  // N3: 끝 글자(받침 있음) + 이. 흔한 한 글자 명사는 말이라 뺀다
  if (bs.length === 2 && b[1] === "이" && fs.length >= 2 && parts(fs[fs.length - 1]).final !== 0 && b[0] === fs[fs.length - 1]) {
    return COMMON_ONE_SYLLABLE.has(b[0]) ? null : withEvidence(0.5);
  }
  if (bs.length !== fs.length) return null;
  // N1: 글자마다 비용을 더한다
  let sum = 0;
  for (let i = 0; i < bs.length; i++) sum += sylCost(bs[i], fs[i]);
  if (sum <= NICKNAME_RULES.maxCost) return withEvidence(sum);
  // N2: 첫 글자의 받침이 다음 글자 초성으로 넘어간다(찬희 → 차니). 다음 글자 모음은 ㅣ 또는 이름 것과 같을 때만
  if (bs.length >= 2) {
    const f0 = parts(fs[0]);
    const b0 = parts(bs[0]);
    const b1 = parts(bs[1]);
    const f1 = parts(fs[1]);
    const moved = FINAL_TO_INIT[f0.final];
    if (
      moved !== undefined &&
      b0.final === 0 &&
      b0.vowel === f0.vowel &&
      familyOf(b0.init) === familyOf(f0.init) &&
      b1.init === moved &&
      b1.final === 0 &&
      (b1.vowel === V_I || b1.vowel === f1.vowel) &&
      bs.slice(2).join("") === fs.slice(2).join("")
    ) {
      return withEvidence(0.4 + (b0.init === f0.init ? 0 : 0.3));
    }
  }
  return null;
}

type Kind = "exact" | "nick";
interface Match {
  target: string;
  kind: Kind;
  cost: number;
}

/** 단어에서 호칭을 뗀 꼴들: [꼴, 호칭을 뗐나(호칭이면 'honor', 조사 꼴이면 'plain'), 부르는 증거(호칭이나 아·야를 뗐다)] */
function bases(word: string): { base: string; tail: "none" | "honor" | "plain"; called: boolean }[] {
  const out: { base: string; tail: "none" | "honor" | "plain"; called: boolean }[] = [{ base: word, tail: "none", called: false }];
  for (const [list, tail] of [
    [HONORIFICS, "honor"],
    [PLAIN_TAILS, "plain"],
  ] as const) {
    for (const t of list) {
      if (word.endsWith(t) && word.length - t.length >= 2) {
        out.push({ base: word.slice(0, -t.length), tail, called: tail === "honor" || EVIDENCE_TAILS.has(t) });
        break;
      }
    }
  }
  return out;
}

export interface NicknameResult {
  /** 보낸 사람 → 대상 → [호칭, 횟수](많은 순) */
  nicknames: Record<string, Record<string, [string, number][]>>;
  /** 대상 → 불린 횟수(호칭 + 이름 그대로) */
  called: Record<string, number>;
  /** 호칭으로 잡힌 단어(단어 목록에서 뺀다) */
  nickWords: Set<string>;
  /** 호칭·이름으로 잡힌 모든 단어(월별 키워드에서 뺀다) */
  callWords: Set<string>;
}

/** 호칭 짝짓기의 곁가지 입력 */
export interface NicknameOptions {
  /** 보낸 사람 → 그 사람이 야·아를 붙여 부른 꼴(조사를 뗀 것). 호칭(형·오빠 …)·@멘션은 words·mentions에서 읽는다 */
  vocatives?: Record<string, ReadonlySet<string>>;
  /** 분석에서 뺀 멤버의 표시 이름·원래 이름. 퍼지 짝짓기에서 미끼 후보로만 쓴다(결과에는 나오지 않는다) */
  excluded?: readonly string[];
}

/**
 * @param words 보낸 사람 → 단어 → 쓴 횟수(words.ts, 뺀 멤버 이름은 이미 거른 것)
 * @param mentions 보낸 사람 → @멘션으로 쓴 단어 → 횟수
 * @param members 대상이 될 수 있는 멤버(표시 이름. stats의 키뿐이다)
 */
export function findNicknames(
  words: Record<string, ReadonlyMap<string, number>>,
  mentions: Record<string, ReadonlyMap<string, number>>,
  members: readonly string[],
  opts: NicknameOptions = {},
): NicknameResult {
  // 이름 꼴 → 멤버. 둘 이상에 겹치는 꼴은 누구인지 몰라 뺀다
  const formOwner = new Map<string, string | null>();
  const ownForms = new Map<string, string[]>();
  for (const m of members) {
    const forms = [...new Set([...nameForms(m), m.toLowerCase()].filter((f) => f.length >= 2))];
    ownForms.set(m, forms);
    for (const f of forms) formOwner.set(f, formOwner.has(f) && formOwner.get(f) !== m ? null : m);
  }
  // 뺀 멤버의 꼴(넣은 멤버와 같은 꼴은 누구인지 몰라 미끼로 쓰지 않는다)
  const decoyForms = [...new Set((opts.excluded ?? []).flatMap((n) => [...nameForms(n), n.toLowerCase()]).filter((f) => f.length >= 2 && !formOwner.has(f)))];

  interface Rank {
    target: string;
    cost: number;
    decoy: boolean;
    needsEvidence: boolean;
  }
  // 꼴 하나가 멤버·미끼마다 얼마나 닮았나(보낸 사람과 무관하니 꼴마다 한 번만 센다)
  const rankCache = new Map<string, Rank[]>();
  const ranksOf = (base: string): Rank[] => {
    const hit = rankCache.get(base);
    if (hit) return hit;
    const best = new Map<string, Rank>();
    const consider = (target: string, f: string, decoy: boolean) => {
      const c = fuzzyCost(base, f);
      if (!c) return;
      const key = `${decoy ? 1 : 0}${target}`;
      const prev = best.get(key);
      if (!prev || c.cost < prev.cost) best.set(key, { target, cost: c.cost, decoy, needsEvidence: c.needsEvidence });
    };
    for (const [m, forms] of ownForms) for (const f of forms) consider(m, f, false);
    for (const f of decoyForms) consider(f, f, true);
    const out = [...best.values()].sort((a, b) => a.cost - b.cost);
    rankCache.set(base, out);
    return out;
  };

  /** evidence: 그 보낸 사람이 부르는 말(야·아·호칭·@멘션)과 같이 쓴 꼴들. null이면 이 단어는 뺀 멤버와 얽혀 어디에도 남기지 않는다 */
  const classify = (word: string, fuzzy: boolean, evidence: ReadonlySet<string>): Match | null | "drop" => {
    let best: Match | null = null;
    // 같은 꼴(조사·호칭 꼬리를 떼고도)
    for (const { base, tail } of bases(word)) {
      const owner = formOwner.get(base);
      if (owner) {
        const m: Match = { target: owner, kind: tail === "honor" ? "nick" : "exact", cost: 0 };
        if (!best || (m.kind === "nick" && best.kind === "exact")) best = m;
        if (tail === "none") break;
      }
    }
    if (!best && fuzzy) {
      const merged = new Map<string, Rank>();
      for (const { base, called } of bases(word)) {
        for (const r of ranksOf(base)) {
          if (r.needsEvidence && !called && !evidence.has(base)) continue;
          const key = `${r.decoy ? 1 : 0}${r.target}`;
          const prev = merged.get(key);
          if (!prev || r.cost < prev.cost) merged.set(key, r);
        }
      }
      const ranked = [...merged.values()].sort((a, b) => a.cost - b.cost);
      if (ranked.length > 0) {
        const top = ranked[0];
        // 1위가 뺀 멤버이거나 뺀 멤버와 비슷하면 누구 얘기인지 몰라 버린다
        const nearDecoy = ranked.some((r) => r.decoy && r.cost - top.cost < NICKNAME_RULES.ambiguousGap);
        if (top.decoy || nearDecoy) return "drop";
        if (ranked.length === 1 || ranked[1].cost - top.cost >= NICKNAME_RULES.ambiguousGap) {
          best = { target: top.target, kind: "nick", cost: top.cost };
        }
      }
    }
    return best;
  };

  const nickCounts: Record<string, Record<string, Map<string, number>>> = {};
  const called: Record<string, number> = {};
  const nickWords = new Set<string>();
  const callWords = new Set<string>();
  for (const [sender, counts] of Object.entries(words)) {
    const ment = mentions[sender];
    // 부르는 증거: 이 사람이 야·아·호칭을 붙여 쓴 꼴, @멘션으로 쓴 꼴
    const evidence = new Set<string>([...(opts.vocatives?.[sender] ?? []), ...(ment?.keys() ?? [])]);
    for (const word of counts.keys()) for (const { base, called } of bases(word)) if (called) evidence.add(base);
    for (const [word, n] of counts) {
      const candidate = n >= NICKNAME_RULES.minCount || (ment?.get(word) ?? 0) >= NICKNAME_RULES.minMentions;
      const m = classify(word, candidate, evidence);
      if (!m || m === "drop" || m.target === sender) continue;
      called[m.target] = (called[m.target] ?? 0) + n;
      callWords.add(word);
      if (m.kind === "nick" && candidate) {
        nickWords.add(word);
        const per = ((nickCounts[sender] ??= {})[m.target] ??= new Map());
        per.set(word, (per.get(word) ?? 0) + n);
      }
    }
  }

  const nicknames: NicknameResult["nicknames"] = {};
  for (const [sender, targets] of Object.entries(nickCounts)) {
    const rows = Object.entries(targets)
      .map(([target, per]) => {
        const terms = [...per].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
        return { target, terms, total: terms.reduce((s, [, c]) => s + c, 0) };
      })
      .sort((a, b) => b.total - a.total || (a.target < b.target ? -1 : 1))
      .slice(0, NICKNAME_RULES.maxTargets);
    nicknames[sender] = Object.fromEntries(rows.map((r) => [r.target, r.terms.slice(0, NICKNAME_RULES.maxTerms)]));
  }
  // 단어는 이름 그대로 쓴 것도 호칭 지도·월별 키워드에서 제외하려고 callWords에 담았다(nickWords는 호칭만)
  return { nicknames, called, nickWords, callWords };
}

// ── 화면·다른 작업이 쓰는 읽기 전용 접근 ──

export interface NicknameRow {
  name: string;
  /** 대상 → 호칭들. 불린 합이 큰 대상부터 */
  targets: { target: string; terms: [string, number][]; total: number }[];
}

/** 호칭 지도(보낸 사람은 메시지 많은 순 people, 대상은 보낸 사람마다 상위 maxTargets). 호칭이 없는 사람은 뺀다 */
export function nicknameRows(
  nicknames: Record<string, Record<string, [string, number][]>> | undefined,
  people: readonly string[],
  maxTargets: number,
): NicknameRow[] {
  const n = nicknames ?? {};
  return people
    .filter((name) => Object.keys(n[name] ?? {}).length > 0)
    .map((name) => ({
      name,
      targets: Object.entries(n[name])
        .map(([target, terms]) => ({ target, terms, total: terms.reduce((s, [, c]) => s + c, 0) }))
        .sort((a, b) => b.total - a.total || (a.target < b.target ? -1 : 1))
        .slice(0, maxTargets),
    }));
}

/**
 * 대상 → 그 사람을 부르는 호칭 상위 perTarget개(모든 보낸 사람의 횟수를 합쳐 많은 순). 작업 3이 프롬프트의 통계 요약에 넣는다.
 * 호칭이 없으면 빈 객체
 */
export function nicknamesByTarget(
  stats: { nicknames?: Record<string, Record<string, [string, number][]>> },
  perTarget = 3,
): Record<string, string[]> {
  const sums: Record<string, Map<string, number>> = {};
  for (const targets of Object.values(stats.nicknames ?? {})) {
    for (const [target, terms] of Object.entries(targets)) {
      const m = (sums[target] ??= new Map());
      for (const [term, c] of terms) m.set(term, (m.get(term) ?? 0) + c);
    }
  }
  return Object.fromEntries(
    Object.entries(sums).map(([target, m]) => [
      target,
      [...m]
        .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
        .slice(0, perTarget)
        .map(([term]) => term),
    ]),
  );
}
