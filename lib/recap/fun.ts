// 연말결산의 재미 순위(v4.2, 2026-12-22 사용자: "좀 더 재밌는 랭킹이나 지표 있으면 좋겠는데 베스트 커플이런거").
// 센 값(lib/stats/fun과 기존 통계)에서 화면에 낼 만한 것만 고르고 말을 붙인다. 문구는 고정이고 AI는 없다. 모자라면 빈 목록·null이라 장면이 빠진다.
// 커플 순위·작대기·사람 가리는 칼답은 세 사람부터다(둘뿐인 방은 둘이 서로뿐)
import { formatCount, formatPercent } from "@/components/stats/format";
import type { YearStats } from "@/lib/stats/compute";
import { type Arrow, type FunStats, type PairCount, pairFun, type PaceTo, type PhraseKey } from "@/lib/stats/fun";
import { PAIR_RULES, type ReplyPairs } from "@/lib/stats/pairs";
import { dealTitles, desc, type Draft, type Row, type TitleCard } from "@/lib/stats/titles";

export const PHRASE_LABEL: Record<PhraseKey, string> = {
  hungry: "배고파",
  sleepy: "졸려",
  tired: "피곤해",
  offwork: "퇴근",
  work: "출근",
  home: "집 가고 싶다",
  drink: "술",
  chicken: "치킨",
  diet: "다이어트",
  gym: "운동",
  wow: "대박",
  crazy: "미쳤다",
  agree: "인정",
  money: "주식·코인·로또",
  meet: "언제 보자",
  birthday: "생일 축하",
  sorry: "미안",
  thanks: "고마워",
  love: "사랑해",
};

export const RECAP_FUN_RULES = {
  /** 웃음 타율을 견줄 사람의 말차례 하한과, 1위가 이만큼은 돼야 장면이 있다 */
  minTurns: 30,
  minLaughRate: 0.05,
  /** 사람 가리는 칼답(v4.4): 늦은 상대가 빠른 상대의 몇 배는 돼야 하는지 */
  minPaceTimes: 1.3,
  /** 티키타카: 말한 사람이 바뀐 횟수 하한 */
  minRally: 10,
  /** 말 영수증: 한 줄의 글 수 하한, 줄 수 하한·상한 */
  minPhrase: 3,
  minPhrases: 4,
  maxPhrases: 8,
  /** '사랑해'가 이만큼도 안 되면 영수증 끝에 따로 적는다 */
  rareLove: 10,
  /** 이색 시상식의 하한 */
  minSilence: 5,
  minMorning: 5,
  minSolo: 6,
  minTexts: 50,
  minCries: 5,
  minAskRate: 0.05,
  minMedia: 10,
  minAttend: 7,
} as const;

export interface RecapFun {
  /** 그해만 센 값이 없어 방 전체 기간으로 셌다(v4.2 전에 만든, 여러 해가 든 대화). 화면이 밝힌다 */
  whole: boolean;
  /** 서로 답장이 많은 두 사람(많은 순, 다섯까지). days·hour는 v4.2부터 만든 대화에만 */
  couples: (PairCount & { days?: number; hour?: number })[];
  /** 1위 커플이 아닌 은근 케미·새벽 커플 */
  hiddenPair: FunStats["hiddenPair"];
  nightPair: FunStats["nightPair"];
  /** 사랑의 작대기(그해 순위 순). mutual이면 서로 가리킨다 */
  arrows: (Arrow & { from: string; mutual: boolean })[];
  /** v4.4 사람 가리는 칼답(차이가 큰 순). v4.4부터 만든 대화에만 있다 */
  pace: { name: string; fast: PaceTo; slow: PaceTo; times: number }[];
  rally: FunStats["rally"];
  /** 웃음 타율 순위 */
  laughs: { name: string; rate: number; hits: number; turns: number }[];
  phrases: { key: PhraseKey; label: string; n: number; who: string; whoN: number }[];
  /** 그해 '사랑해'가 든 글 수. 영수증 줄에 이미 있거나 드물지 않으면 null */
  loves: number | null;
  /** 이색 시상식 */
  awards: TitleCard[];
}

/** 예전 통계의 단짝 지도는 받은 사람마다 상위 몇 명만 남았다. 빠진 사람이 있어도 몇 번뿐일 때만 작대기·은근 케미를 믿는다 */
const complete = (pairs: ReplyPairs) => Object.values(pairs).every((row) => Object.keys(row).length < PAIR_RULES.perPerson || Math.min(...Object.values(row)) < 15);

function awards(stats: YearStats, pair: boolean): TitleCard[] {
  const R = RECAP_FUN_RULES;
  const f = stats.fun;
  const texts = (name: string) => stats.style?.[name]?.texts ?? 0;
  const drafts: Draft[] = [];
  const give = (base: Draft["base"], rows: Row[], min: number, show: (v: number) => string, solo = show) => {
    const all = desc(rows);
    // 1:1은 1위만 하한을 넘으면 둘을 견주고, 단톡은 하한 아래를 순위에서 뺀다
    const ranked = pair ? all : all.filter(([, v]) => v >= min);
    if (ranked.length > 0 && ranked[0][1] >= min) drafts.push({ base, ranked, show, solo });
  };
  const times = (v: number) => `${formatCount(v)}번`;
  const rated = (rate: (name: string) => number | undefined): Row[] => Object.keys(stats.byPerson).filter((n) => texts(n) >= R.minTexts).map((n) => [n, rate(n) ?? 0]);
  give({ key: "silence", emoji: "🧊", title: "갑분싸상", desc: "이 사람 말 뒤로 6시간 넘게 조용했다" }, Object.entries(stats.closings), R.minSilence, times, (v) => `6시간 정적 ${times(v)}`);
  if (f) {
    give({ key: "morning", emoji: "🌅", title: "아침 문지기", desc: "새벽 5시가 지나고 그날 첫 톡을 가장 많이 보냈다" }, Object.entries(f.firsts), R.minMorning, (v) => `${formatCount(v)}일`, (v) => `첫 톡 ${formatCount(v)}일`);
    give({ key: "solo", emoji: "🎤", title: "혼잣말왕", desc: "답이 오기 전에 혼자 이어 보낸 글이 가장 길다" }, Object.entries(f.solo), R.minSolo, (v) => `${formatCount(v)}개`, (v) => `혼자 ${formatCount(v)}개 연속`);
    const per100 = (v: number) => `${(Math.round(v * 10) / 10).toLocaleString("ko-KR")}개`;
    // 0.05보다 작으면 "0개"로 보인다
    give({ key: "cry", emoji: "😭", title: "눈물왕", desc: "글 100개에 ㅠㅠ가 든 글이 가장 많다" }, rated((n) => (pair || (f.cries[n] ?? 0) >= R.minCries ? ((f.cries[n] ?? 0) / texts(n)) * 100 : 0)), 0.5, per100, (v) => `글 100개에 ㅠㅠ ${per100(v)}`);
  }
  give({ key: "ask", emoji: "❓", title: "물음표 살인마", desc: "물음표가 든 글 비율 1위" }, rated((n) => stats.questionRate[n]), R.minAskRate, formatPercent, (v) => `글의 ${formatPercent(v)}가 질문`);
  if (f) give({ key: "attend", emoji: "📅", title: "개근상", desc: "메시지를 보낸 날이 가장 많다" }, Object.entries(f.days), R.minAttend, (v) => `${formatCount(v)}일`, (v) => `${formatCount(v)}일 출석`);
  const media = (key: "photo" | "link"): Row[] => Object.entries(stats.media).map(([n, m]) => [n, m[key]]);
  give({ key: "photo", emoji: "📸", title: "전속 사진사", desc: "사진을 가장 많이 올렸다" }, media("photo"), R.minMedia, times, (v) => `사진 ${times(v)}`);
  give({ key: "link", emoji: "🔗", title: "링크 배달부", desc: "링크를 가장 많이 날랐다" }, media("link"), R.minMedia, (v) => `${formatCount(v)}개`, (v) => `링크 ${formatCount(v)}개`);
  return dealTitles(drafts, pair);
}

/** order: 그해 말한 사람(많은 순). 이 밖의 사람(전체 기간으로 셀 때 그해엔 없던 사람)은 넣지 않는다 */
export function recapFun(stats: YearStats, order: readonly string[], whole: boolean): RecapFun {
  const R = RECAP_FUN_RULES;
  const here = new Set(order);
  const both = <T extends PairCount>(p: T | null | undefined): p is T => !!p && here.has(p.a) && here.has(p.b);
  const group = order.length > 2;
  const f = stats.fun;
  const old = f || !stats.replyPairs ? null : pairFun(stats.replyPairs);
  const sure = f !== undefined || (stats.replyPairs !== undefined && complete(stats.replyPairs));

  const couples = group ? (f?.pairs ?? old?.pairs ?? []).filter((p) => both(p) && p.n >= PAIR_RULES.minPair).slice(0, 5) : [];
  const other = <T extends PairCount>(p: T | null | undefined): T | null => (group && couples.length > 0 && both(p) && !(p.a === couples[0].a && p.b === couples[0].b) ? p : null);
  const map = group && sure ? (f?.arrows ?? old?.arrows ?? {}) : {};
  const arrows = order.flatMap((from) => {
    const x = map[from];
    return x && here.has(x.to) ? [{ ...x, from, mutual: map[x.to]?.to === from }] : [];
  });

  // 0초(모두 같은 분에 답함)로는 나눌 수 없어 1초로 본다
  const pace = Object.entries(f?.pace ?? {})
    .map(([name, x]) => ({ name, ...x, times: x.slow.sec / Math.max(1, x.fast.sec) }))
    .filter((x) => group && [x.name, x.fast.to, x.slow.to].every((n) => here.has(n)) && x.times >= R.minPaceTimes)
    .sort((x, y) => y.times - x.times || (x.name < y.name ? -1 : 1));

  const laughs = Object.entries(f?.laughs ?? {})
    .filter(([name, l]) => here.has(name) && l.turns >= R.minTurns)
    .map(([name, l]) => ({ name, rate: l.hits / l.turns, ...l }))
    .sort((x, y) => y.rate - x.rate || y.hits - x.hits || (x.name < y.name ? -1 : 1));
  const phrases = (f?.phrases ?? [])
    .flatMap(([key, n, who, whoN]) => (n >= R.minPhrase && who !== null ? [{ key, label: PHRASE_LABEL[key], n, who, whoN }] : []))
    .sort((x, y) => y.n - x.n)
    .slice(0, R.maxPhrases);
  const receipt = phrases.length >= R.minPhrases ? phrases : [];
  const love = f?.phrases.find(([key]) => key === "love")?.[1] ?? null;
  return {
    whole,
    couples,
    hiddenPair: sure ? other(f?.hiddenPair ?? old?.hiddenPair) : null,
    nightPair: other(f?.nightPair),
    arrows: arrows.length > 2 ? arrows : [],
    pace,
    rally: f?.rally && f.rally.turns >= R.minRally ? f.rally : null,
    laughs: laughs.length > 1 && laughs[0].rate >= R.minLaughRate ? laughs : [],
    phrases: receipt,
    loves: receipt.length > 0 && love !== null && love < R.rareLove && !receipt.some((p) => p.key === "love") ? love : null,
    awards: awards(stats, order.length === 2),
  };
}

/** 작대기 한 줄 요약 */
export function arrowHeadline(arrows: RecapFun["arrows"]): string {
  const pairs = arrows.filter((x) => x.mutual).length / 2;
  if (pairs >= 1) return `통한 사이 ${pairs}쌍`;
  const votes = new Map<string, number>();
  for (const x of arrows) votes.set(x.to, (votes.get(x.to) ?? 0) + 1);
  const [name, n] = [...votes].sort((x, y) => y[1] - x[1])[0];
  return n * 2 > arrows.length ? `${name}에게 몰렸다` : "모두 엇갈렸다";
}

/** 웃음 타율을 야구처럼: 0.187 → ".187" */
export const battingAverage = (rate: number) => (rate >= 1 ? "1.000" : rate.toFixed(3).slice(1));

/** 초 → "45초" · "1분 30초" · "2분" */
export function paceText(sec: number): string {
  const m = Math.floor(sec / 60);
  const rest = sec % 60;
  return [...(m > 0 ? [`${m}분`] : []), ...(rest > 0 || m === 0 ? [`${rest}초`] : [])].join(" ");
}

/** 사람 가리는 칼답 한 줄 */
export function paceQuip(times: number): string {
  if (times >= 2) return "알림을 보고 고민한 게 분명하다";
  return times >= 1.6 ? "손가락에도 온도 차가 있다" : "티 안 나게 조금 가린다";
}

/** 티키타카 한 줄 */
export function rallyQuip(turns: number): string {
  if (turns >= 60) return "이 정도면 전화를 했어야";
  if (turns >= 30) return "둘 다 할 일이 없던 게 분명하다";
  return "손가락 쉴 틈이 없었다";
}
