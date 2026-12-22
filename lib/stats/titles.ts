// '누가 더 ___' 칭호 카드(v2.9, v3.3 공정하게). 코드가 통계로 정한다(AI 비용 없음). 1:1은 두 사람을 "A 값 vs B 값"으로 견주고, 단톡은 방 전체 1위 한 사람과 그 값.
// v3.3: 말 많은 사람이 다 가져가지 않게 ① 절대 개수 대신 비율(ㅋ = 글 메시지당 ㅋ 수, 새벽요정 = 자기 메시지 중 밤 비율; 최소 메시지 수 이상인 사람만)
// ② 한 사람에 칭호 하나 우선(단톡): 정해진 순서로 칭호를 고르며, 1위가 이미 칭호를 가졌고 아직 칭호 없는 다음 순위의 값이 1위의 TITLE_RULES.shareRatio 이상이면
// (작을수록 좋은 칭호는 1위 값의 1/shareRatio 이하면) 그 사람에게 준다. 아니면 1위가 겹쳐 받는다 ③ 의미 없는 값이면 칭호를 뺀다(읽씹 마스터: 답장 중앙값이 GHOST_MIN_MS 이상이고 방 전체 중앙값의 ghostTimes배 이상)
// ④ 새 칭호: 인기쟁이(가장 많이 불린 사람), 베프 페어(서로 답장이 가장 많은 두 사람). 데이터가 모자라면(문턱 미달·예전 통계에 필드 없음) 그 칭호는 뺀다. 이름은 stats의 키(뺀 멤버는 처음부터 없다)
import { formatCount, formatDuration, formatPercent } from "@/components/stats/format";
import { LONG_MESSAGE_CHARS } from "@/lib/config";
import type { YearStats } from "./compute";
import { bestPair } from "./pairs";
import { NIGHT_RANGE } from "./quips";

/** v4.2 연말결산의 이색 시상식(lib/recap/fun)이 쓰는 칭호 */
export type AwardKey = "silence" | "morning" | "solo" | "cry" | "ask" | "photo" | "link" | "attend";

export interface TitleCard {
  key: "obsessed" | "speedy" | "ghost" | "laugh" | "essay" | "owl" | "popular" | "bff" | AwardKey;
  emoji: string;
  /** 칭호 */
  title: string;
  /** 무엇으로 정했는지 한 줄 */
  desc: string;
  winner: string;
  value: string;
  /**
   * v3.4: 1:1에서 값이 큰 쪽이 1위인 칭호만, 두 사람 값을 한 막대에 나눠 그린다([1위, 2위]). 작은 쪽이 1위인 칭호(광속답장러)는
   * 막대가 긴 쪽이 지는 쪽이라 헷갈려서 없다. 단톡·베프 페어에도 없다
   */
  split?: [Row, Row];
}

export const TITLE_RULES = {
  /** 먼저 말 걸기가 모두 합쳐 이만큼은 돼야 한다 */
  minInitiations: 5,
  /** 답장 속도를 견줄 사람의 메시지 수 하한(그런 사람이 둘 이상) */
  minReplyMessages: 10,
  /** ㅋ 폭격기: ㅋ 글자 수 하한(그 사람) */
  minLaughChars: 10,
  /** ㅋ 비율·장문 비율을 견줄 사람의 글 메시지 수 하한 */
  minLongTexts: 20,
  /** ㅋ 폭격기: 글 메시지당 ㅋ 글자 수 하한. 이보다 적은 사람은 견주지 않는다(모두 적으면 칭호를 뺀다. "글 하나에 ㅋ 0개" 방지) */
  minLaughRate: 0.3,
  /** 장문 장인: 장문 비율 하한. 이보다 적은 사람은 견주지 않는다(모두 적으면 칭호를 뺀다. "글의 0%" 방지) */
  minLongRate: 0.02,
  /** 새벽요정의 밤 메시지 수 하한(그 사람) */
  minNight: 5,
  /** 새벽요정 비율을 견줄 사람의 메시지 수 하한 */
  minNightMessages: 20,
  /** 한 사람에 칭호 하나: 다음 순위가 1위 값의 이 비율 이상이면 그 사람에게 */
  shareRatio: 0.7,
  /** 읽씹 마스터: 답장 중앙값 하한(10분)과 방 전체 중앙값의 몇 배 이상이어야 하는지 */
  ghostMinMs: 10 * 60_000,
  ghostTimes: 1.5,
  /** 인기쟁이: 불린 횟수 하한(단톡만) */
  minCalled: 10,
} as const;

/** 칭호를 정하는 데 쓰는 통계. 한 해만 센 통계(YearOnlyStats)로도 된다 */
export type TitleStats = Pick<YearStats, "byPerson" | "initiations" | "replyMedianMs" | "replyMedianAll" | "laughChars" | "style" | "nightByPerson" | "called" | "replyPairs">;

const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
export type Row = [name: string, value: number];
/** 큰 순(동률은 이름 순) */
export const desc = (rows: Row[]) => [...rows].sort(([a, x], [b, y]) => y - x || byName(a, b));
const asc = (rows: Row[]) => [...rows].sort(([a, x], [b, y]) => x - y || byName(a, b));
const rowsOf = (rec: Record<string, number | null | undefined> | undefined, keep: (name: string, v: number) => boolean = () => true): Row[] =>
  Object.entries(rec ?? {}).filter((e): e is Row => typeof e[1] === "number" && Number.isFinite(e[1]) && keep(e[0], e[1]));

/** 순위 rows(1위가 맨 앞)로 칭호 한 장: 1:1이면 두 사람(큰 값이 1위면 나눈 막대도), 아니면 1위만 */
function card(
  base: Omit<TitleCard, "winner" | "value" | "split">,
  ranked: Row[],
  pair: boolean,
  show: (v: number) => string,
  solo: (v: number) => string,
  smaller = false,
): TitleCard {
  const [[winner, v]] = ranked;
  const versus = pair && ranked.length === 2;
  const value = versus ? `${winner} ${show(v)} vs ${ranked[1][0]} ${show(ranked[1][1])}` : `${winner} · ${solo(v)}`;
  const split = versus && !smaller && v > 0 ? { split: [ranked[0], ranked[1]] as [Row, Row] } : {};
  return { ...base, winner, value, ...split };
}

/**
 * 한 사람에 칭호 하나(단톡): 1위가 이미 칭호를 가졌으면, 아직 칭호 없는 다음 순위 중 가장 앞 사람의 값이 1위의 shareRatio 이상일 때(smaller면 1/shareRatio 이하) 그를 맨 앞으로 올린다
 */
export function spread(ranked: Row[], taken: ReadonlySet<string>, smaller = false): Row[] {
  if (ranked.length < 2 || !taken.has(ranked[0][0])) return ranked;
  const next = ranked.findIndex(([name], i) => i > 0 && !taken.has(name));
  if (next < 0) return ranked;
  const top = ranked[0][1];
  const v = ranked[next][1];
  const ok = smaller ? v <= top / TITLE_RULES.shareRatio : v >= top * TITLE_RULES.shareRatio;
  return ok ? [ranked[next], ...ranked.filter((_, i) => i !== next)] : ranked;
}

/** 칭호 하나를 정할 재료: 순위(1위가 맨 앞)와 값을 적는 법 */
export interface Draft {
  base: Omit<TitleCard, "winner" | "value" | "split">;
  ranked: Row[];
  show: (v: number) => string;
  solo: (v: number) => string;
  smaller?: boolean;
}

/** 순위들을 칭호 카드로. 단톡은 한 사람에 하나 우선(spread), 1:1은 두 사람 값을 견준다 */
export function dealTitles(drafts: Draft[], pair: boolean): TitleCard[] {
  const taken = new Set<string>();
  return drafts.map((d) => {
    const ranked = pair ? d.ranked : spread(d.ranked, taken, d.smaller);
    taken.add(ranked[0][0]);
    return card(d.base, ranked, pair, d.show, d.solo, d.smaller);
  });
}

const oneDecimal = (v: number) => `${(Math.round(v * 10) / 10).toLocaleString("ko-KR")}개`;

export function titleCards(stats: TitleStats): TitleCard[] {
  const people = Object.keys(stats.byPerson);
  const pair = people.length === 2;
  const drafts: Draft[] = [];
  /** 비율 하한: 1:1은 1위가 하한을 넘을 때만 두 사람을 견주고, 단톡은 하한 아래 사람을 순위에서 뺀다(그 사람에게 칭호가 넘어가지 않게) */
  const atLeast = (ranked: Row[], min: number): Row[] => (pair ? (ranked.length > 0 && ranked[0][1] >= min ? ranked : []) : ranked.filter(([, v]) => v >= min));

  const starts = desc(rowsOf(stats.initiations));
  const totalStarts = starts.reduce((n, [, v]) => n + v, 0);
  if (totalStarts >= TITLE_RULES.minInitiations) {
    // 1:1 두 비율의 합이 100%가 되게 1위 비율을 먼저 반올림한다
    const first = Math.round((starts[0][1] / totalStarts) * 100);
    const shares: Row[] = starts.map(([name, v], i) => [name, i === 0 ? first : pair ? 100 - first : Math.round((v / totalStarts) * 100)]);
    drafts.push({ base: { key: "obsessed", emoji: "📲", title: "집착왕", desc: "먼저 말 건 비율 1위" }, ranked: shares, show: (v) => `${v}%`, solo: (v) => `대화 시작의 ${v}%` });
  }

  const replies = rowsOf(stats.replyMedianMs, (name) => (stats.byPerson[name] ?? 0) >= TITLE_RULES.minReplyMessages);
  const fast = asc(replies);
  if (fast.length >= 2 && fast[0][1] < fast[fast.length - 1][1]) {
    drafts.push({ base: { key: "speedy", emoji: "⚡", title: "광속답장러", desc: "답장 중앙값이 가장 짧다" }, ranked: fast, show: formatDuration, solo: (v) => `중앙값 ${formatDuration(v)}`, smaller: true });
    const slow = desc(replies);
    const room = stats.replyMedianAll;
    // 의미 있는 느림만: 10분 이상이고 방 전체 중앙값의 1.5배 이상
    if (typeof room === "number" && slow[0][1] >= TITLE_RULES.ghostMinMs && slow[0][1] >= room * TITLE_RULES.ghostTimes) {
      drafts.push({ base: { key: "ghost", emoji: "👻", title: "읽씹 마스터", desc: "답장 중앙값이 가장 길다" }, ranked: slow, show: formatDuration, solo: (v) => `중앙값 ${formatDuration(v)}` });
    }
  }

  const laughs = atLeast(
    desc(
      Object.entries(stats.laughChars ?? {})
        .filter(([name, n]) => n >= TITLE_RULES.minLaughChars && (stats.style?.[name]?.texts ?? 0) >= TITLE_RULES.minLongTexts)
        .map(([name, n]): Row => [name, n / stats.style![name].texts]),
    ),
    TITLE_RULES.minLaughRate,
  );
  if (laughs.length > 0) {
    drafts.push({ base: { key: "laugh", emoji: "🤣", title: "ㅋ 폭격기", desc: "글 메시지당 ㅋ가 가장 많다" }, ranked: laughs, show: oneDecimal, solo: (v) => `글 하나에 ㅋ ${oneDecimal(v)}` });
  }

  const long = atLeast(
    desc(
      Object.entries(stats.style ?? {})
        .filter(([, st]) => st.texts >= TITLE_RULES.minLongTexts)
        .map(([name, st]): Row => [name, st.long / st.texts]),
    ),
    TITLE_RULES.minLongRate,
  );
  if (long.length > 0) {
    drafts.push({ base: { key: "essay", emoji: "📜", title: "장문 장인", desc: `${LONG_MESSAGE_CHARS}자 이상 메시지 비율 1위` }, ranked: long, show: formatPercent, solo: (v) => `글의 ${formatPercent(v)}` });
  }

  const owls = desc(
    Object.entries(stats.nightByPerson ?? {})
      .filter(([name, n]) => n >= TITLE_RULES.minNight && (stats.byPerson[name] ?? 0) >= TITLE_RULES.minNightMessages)
      .map(([name, n]): Row => [name, n / stats.byPerson[name]]),
  );
  if (owls.length > 0) {
    drafts.push({ base: { key: "owl", emoji: "🦉", title: "새벽요정", desc: `${NIGHT_RANGE} 메시지 비율 1위` }, ranked: owls, show: formatPercent, solo: (v) => `메시지의 ${formatPercent(v)}가 밤` });
  }

  // 단톡 전용: 인기쟁이(불린 횟수). 1:1은 서로가 서로를 부르는 것뿐이라 뺀다
  const called = desc(rowsOf(stats.called));
  if (!pair && called.length > 0 && called[0][1] >= TITLE_RULES.minCalled) {
    drafts.push({ base: { key: "popular", emoji: "💌", title: "인기쟁이", desc: "이름·별명으로 가장 많이 불렸다" }, ranked: called, show: (v) => `${formatCount(v)}번`, solo: (v) => `불린 횟수 ${formatCount(v)}번` });
  }

  const out = dealTitles(drafts, pair);

  // 베프 페어: 사람이 아니라 짝이라 한 사람에 하나 규칙에서 빼고, 단톡에서만(1:1은 둘이 서로뿐)
  const bff = pair ? null : bestPair(stats.replyPairs);
  if (bff) {
    out.push({
      key: "bff",
      emoji: "🤝",
      title: "베프 페어",
      desc: "서로 답장이 가장 많은 두 사람",
      winner: bff.a,
      value: `${bff.a} ↔ ${bff.b} · 서로 답장 ${formatCount(bff.n)}번`,
    });
  }
  return out;
}
