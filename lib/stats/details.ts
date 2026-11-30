// 숫자 부록(v2.9): 읽씹 리포트·대화 버릇·자주 쓰는 단어. 코드가 통계로 만든다(AI 비용 없음). 리포트 끝(마무리 뒤)의 표·목록이 쓴다.
// v3.4: 대화 지분 막대(shareRows), 읽씹 비율·단짝 횟수 막대의 길이(ratio), 버릇 표 칸의 진하기(levels)도 여기서 정한다.
// v3.3: 호칭 지도·단짝 지도·월별 키워드 카드와 뒤집은 버릇 표(줄 = 사람)도 여기서 만든다. 사람은 메시지 많은 순(동률은 이름 순)으로 DETAIL_RULES.maxPeople(20)명까지. 예전 통계(필드 없음)는 빈 목록이라 화면이 그 카드를 뺀다
import { formatDuration, formatPercent, topPeople } from "@/components/stats/format";
import type { ChatStats } from "./compute";
import { type NicknameRow, nicknameRows } from "./nicknames";
import { partnerRows } from "./pairs";

export const DETAIL_RULES = {
  /** 모든 목록(읽씹 리포트·버릇 표·단어·호칭·단짝)에 보이는 사람 수(메시지 많은 순) */
  maxPeople: 20,
  /** 대화 버릇을 비율로 낼 글 메시지 수 하한(v3.3: 모두 보이게 10 → 5) */
  minHabitTexts: 5,
  /** 읽씹 리포트에 넣을 차례 수 하한 */
  minTurns: 5,
  /** 호칭 지도: 사람마다 보이는 대상 수 */
  nicknameTargets: 3,
} as const;

/** 대화 버릇 표의 칸: 짧은 기호(머리), 이름(title·aria-label·기호 설명), 값 계산 */
export const HABIT_COLUMNS = [
  { key: "exclaim", symbol: "!", name: "느낌표" },
  { key: "question", symbol: "?", name: "물음표" },
  { key: "tilde", symbol: "~", name: "물결" },
  { key: "ellipsis", symbol: "…", name: "말줄임" },
  { key: "jamo", symbol: "ㅇㅇ", name: "자음 축약" },
  { key: "english", symbol: "A", name: "영어" },
  { key: "link", symbol: "🔗", name: "링크" },
  { key: "emoticon", symbol: "😀", name: "이모티콘" },
] as const;

const ranked = (stats: ChatStats) => topPeople(stats, Object.keys(stats.byPerson).length).people;

export interface UnansweredRow {
  name: string;
  turns: number;
  ignored: number;
  rate: string;
  /** 막대 길이(0~1): 그 사람의 답 못 받은 비율 ÷ 목록에서 가장 높은 비율 */
  bar: number;
  /** 가장 오래 기다린 시간("2일 3시간"). 없으면 "-" */
  maxWait: string;
  maxStreak: number;
}

/** 읽씹 리포트: 차례가 DETAIL_RULES.minTurns번 이상인 사람 */
export function unansweredRows(stats: ChatStats): UnansweredRow[] {
  const u = stats.unanswered ?? {};
  const names = ranked(stats)
    .filter((name) => (u[name]?.turns ?? 0) >= DETAIL_RULES.minTurns)
    .slice(0, DETAIL_RULES.maxPeople);
  const top = Math.max(0, ...names.map((name) => u[name].ignored / u[name].turns));
  return names.map((name) => {
    const r = u[name];
    const ratio = r.ignored / r.turns;
    return { name, turns: r.turns, ignored: r.ignored, rate: formatPercent(ratio), bar: top > 0 ? ratio / top : 0, maxWait: formatDuration(r.maxWaitMs), maxStreak: r.maxStreak };
  });
}

/**
 * 대화 지분(v3.4): 메시지 많은 순 DETAIL_RULES.maxPeople명. 막대 길이(bar)는 1위 지분을 1로 둔 비율이라 사람이 많아도 차이가 보인다.
 * 말한 사람이 둘 미만이면 빈 목록(견줄 게 없다)
 */
export function shareRows(stats: ChatStats): { name: string; share: string; count: number; bar: number }[] {
  const people = ranked(stats).filter((name) => (stats.byPerson[name] ?? 0) > 0).slice(0, DETAIL_RULES.maxPeople);
  if (people.length < 2 || stats.total <= 0) return [];
  const top = stats.byPerson[people[0]];
  return people.map((name) => ({ name, share: formatPercent(stats.byPerson[name] / stats.total), count: stats.byPerson[name], bar: stats.byPerson[name] / top }));
}

/** 버릇 표 칸의 %: 세 자리("100")는 375px의 좁은 칸을 넘어 옆 칸과 겹치므로 100은 "99+"로 줄인다 */
export const percentCell = (ratio: number): string => {
  const n = Math.round(ratio * 100);
  return n >= 100 ? "99+" : String(n);
};

/**
 * 대화 버릇 표(v3.3): 줄은 사람(글 메시지 DETAIL_RULES.minHabitTexts개 이상, 메시지 많은 순 최대 maxPeople명), 칸은 버릇(HABIT_COLUMNS).
 * 값은 글 메시지 중 그 버릇이 든 %(숫자만, 표 위 설명이 %라고 알린다), 이모티콘만 전체 메시지 중 이모티콘 메시지 %(카톡은 유니코드 이모지가 거의 없다). 모든 사람 값이 같은 칸(모두 0 포함)은 뺀다.
 * tops는 칸마다 1위 사람 번호(동률이면 앞사람)
 */
/** 버릇 표 칸 진하기 단계 수(1~HABIT_LEVELS, 0은 칠하지 않는다) */
export const HABIT_LEVELS = 3;
/** 칸 1위 값에 견준 비율이 이 이상이면 2단계·3단계(그 아래는 1단계). 1위 근처만 가장 진해서 표가 한 색으로 뭉개지지 않는다 */
export const HABIT_STEPS = { mid: 0.5, top: 0.9 } as const;

export function habitTable(stats: ChatStats): {
  people: string[];
  columns: (typeof HABIT_COLUMNS)[number][];
  rows: { name: string; values: string[]; levels: number[] }[];
  tops: number[];
} {
  const h = stats.habits ?? {};
  const texts = (name: string) => stats.style?.[name]?.texts ?? 0;
  const people = ranked(stats)
    .filter((name) => h[name] && texts(name) >= DETAIL_RULES.minHabitTexts)
    .slice(0, DETAIL_RULES.maxPeople);
  const ratio = (name: string, key: (typeof HABIT_COLUMNS)[number]["key"]) =>
    key === "emoticon" ? (stats.media[name]?.emoticon ?? 0) / Math.max(1, stats.byPerson[name] ?? 0) : h[name][key] / texts(name);
  const kept = HABIT_COLUMNS.map((c) => ({ c, v: people.map((n) => ratio(n, c.key)) })).filter(({ v }) => v.length > 1 && v.some((x) => x !== v[0]));
  if (kept.length === 0) return { people: [], columns: [], rows: [], tops: [] };
  return {
    people,
    columns: kept.map(({ c }) => c),
    // v3.4 진하기: 그 칸(버릇)의 1위 값에 견준 단계(HABIT_STEPS). 0이면 0, 1위는 HABIT_LEVELS
    rows: people.map((name, i) => ({
      name,
      values: kept.map(({ v }) => percentCell(v[i])),
      levels: kept.map(({ v }) => {
        const top = Math.max(...v);
        if (!(v[i] > 0 && top > 0)) return 0;
        const r = v[i] / top;
        return r >= HABIT_STEPS.top ? HABIT_LEVELS : r >= HABIT_STEPS.mid ? 2 : 1;
      }),
    })),
    tops: kept.map(({ v }) => v.indexOf(Math.max(...v))),
  };
}

/** 호칭 지도 카드의 줄(보낸 사람마다 대상 상위 DETAIL_RULES.nicknameTargets) */
export const nicknameCardRows = (stats: ChatStats): NicknameRow[] =>
  nicknameRows(stats.nicknames, ranked(stats).slice(0, DETAIL_RULES.maxPeople), DETAIL_RULES.nicknameTargets);

/** 단짝 지도 카드의 줄: 사람마다 '가장 많이 답해 주는 사람'. bar는 목록에서 가장 많은 횟수를 1로 둔 막대 길이(v3.4) */
export function partnerCardRows(stats: ChatStats): { name: string; partner: string; n: number; bar: number }[] {
  const rows = partnerRows(stats.replyPairs, ranked(stats).slice(0, DETAIL_RULES.maxPeople));
  const top = Math.max(0, ...rows.map((r) => r.n));
  return rows.map((r) => ({ ...r, bar: top > 0 ? r.n / top : 0 }));
}

/** 월별 키워드 카드의 줄(달 순서, "24년 6월") */
export function keywordRows(stats: ChatStats): { label: string; word: string; count: number }[] {
  return (stats.monthKeywords ?? []).map(({ month, word, count }) => ({ label: `${month.slice(2, 4)}년 ${Number(month.slice(5))}월`, word, count }));
}

/** 월별 키워드가 이 달 수를 넘으면 화면은 연도별 한 줄로 묶는다(v3.3: 최대 60달이라 휴대폰에서 한 달 한 줄은 너무 길다) */
export const KEYWORD_GROUP_FROM = 12;

/** 월별 키워드를 연도별로 묶은 줄("2024" → [1월 대전, 6월 방어 …]). 연도·달 순서 */
export function keywordYears(stats: ChatStats): { year: string; months: { month: number; word: string; count: number }[] }[] {
  const out: { year: string; months: { month: number; word: string; count: number }[] }[] = [];
  for (const { month, word, count } of stats.monthKeywords ?? []) {
    const year = month.slice(0, 4);
    if (out.at(-1)?.year !== year) out.push({ year, months: [] });
    out.at(-1)!.months.push({ month: Number(month.slice(5)), word, count });
  }
  return out;
}

/** 자주 쓰는 단어: 단어가 있는 사람 */
export function wordRows(stats: ChatStats): { name: string; words: [string, number][] }[] {
  const w = stats.topWords ?? {};
  return ranked(stats)
    .filter((name) => (w[name]?.length ?? 0) > 0)
    .slice(0, DETAIL_RULES.maxPeople)
    .map((name) => ({ name, words: w[name] }));
}
