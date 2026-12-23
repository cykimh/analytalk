// 넘겨 보는 연말결산(v4.1, components/recap/RecapDeck)의 장면 순서와 셈. DOM 없이 테스트한다. 값은 모두 lib/recap/build의 Recap에서 온다
import { prizePages } from "./ai";
import type { Recap } from "./build";

export type SceneKey =
  | "cover" | "total" | "days" | "streak" | "busiest" | "months" | "lastYear" | "hours"
  | "king" | "ranking" | "kings" | "swing"
  | "couple" | "arrows" | "pace" | "rally" | "laughs" | "receipt" | "titles" | "awards"
  | "events" | "quote" | "prizes" | "prizes2" | "prizes3"
  | "room" | "prophecy" | "final";

/** 칭호는 한 화면에 여섯 개까지. 넘으면 앞에서부터(lib/stats/titles의 순서) 여섯만 보이고 나머지는 카드 보기에 있다 */
export const DECK_TITLES = 6;

/** 작대기 장면에 그리는 사람 수. 넘으면 말 많은 순으로 여덟까지(모두는 카드 보기에) */
export const DECK_ARROWS = 8;

/**
 * 이 결산에 있는 장면: 방(메시지·날·달·시간) → 사람(수다왕·순위·떡상 잠수) → 사이(커플·작대기·칼답·티키타카)와 재미 순위 → AI가 쓴 사건·한마디·상(v4.5) → 방 유형 → 내년 예언 → 마지막.
 * AI가 주는 상이 있으면 통계로 주는 이색 시상식은 카드 보기에만 둔다(시상식이 두 번 나오지 않게).
 * 보여 줄 값이 없는 장면은 뺀다(기록이 한 달뿐이면 월별·이달의 수다왕, 하루뿐인 연속, 견줄 작년, 한 해만 센 통계의 시간대·칭호, 크게 달라진 사람이 없는 떡상·잠수, 모자란 재미 순위)
 */
export function deckScenes(r: Recap): SceneKey[] {
  const months = r.months.filter((n) => n !== null && n > 0).length;
  const prizes = prizePages(r.ai?.awards ?? []).length;
  const scenes: [SceneKey, boolean][] = [
    ["cover", true],
    ["total", true],
    ["days", true],
    ["streak", r.streak.days > 1],
    ["busiest", true],
    ["months", months > 1],
    ["lastYear", r.lastYear !== null],
    ["hours", r.hours !== null && r.topHour !== null],
    ["king", true],
    ["ranking", true],
    ["kings", r.monthKings.length > 1],
    ["swing", r.swing !== null],
    ["couple", r.fun.couples.length > 0],
    ["arrows", deckArrows(r).length > 2],
    ["pace", r.fun.pace.length > 0],
    ["rally", r.fun.rally !== null],
    ["laughs", r.fun.laughs.length > 0],
    ["receipt", r.fun.phrases.length > 0],
    ["titles", r.titles.length > 0],
    ["events", (r.ai?.events.length ?? 0) > 0],
    ["quote", (r.ai?.lines.length ?? 0) > 0],
    ["prizes", prizes > 0],
    ["prizes2", prizes > 1],
    ["prizes3", prizes > 2],
    ["awards", prizes === 0 && r.fun.awards.length > 1],
    ["room", true],
    ["prophecy", (r.ai?.prophecies.length ?? 0) > 0],
    ["final", true],
  ];
  return scenes.flatMap(([key, on]) => (on ? [key] : []));
}

/** 작대기 장면의 줄: 말 많은 순 DECK_ARROWS명 안에서 서로를 가리키는 것만 */
export function deckArrows(r: Pick<Recap, "ranking" | "fun">): Recap["fun"]["arrows"] {
  const shown = new Set(r.ranking.slice(0, DECK_ARROWS).map((x) => x.name));
  return r.fun.arrows.filter((x) => shown.has(x.from) && shown.has(x.to));
}

/** 커플 장면 아래의 칸: 은근 케미·새벽 커플이 있으면 그것부터, 모자라면 2위·3위로 세 칸까지 */
export function coupleRunners(f: Recap["fun"]): { key: string; emoji: string; label: string; a: string; b: string; value: string }[] {
  const ko = (n: number) => n.toLocaleString("ko-KR");
  const special = [
    ...(f.hiddenPair ? [{ key: "hidden", emoji: "🫣", label: "은근 케미", a: f.hiddenPair.a, b: f.hiddenPair.b, value: `말수에 비해 ${f.hiddenPair.times}배 자주` }] : []),
    ...(f.nightPair ? [{ key: "night", emoji: "🌙", label: "새벽 커플", a: f.nightPair.a, b: f.nightPair.b, value: `새벽 답장 ${ko(f.nightPair.n)}번` }] : []),
  ];
  const next = f.couples.slice(1, 4 - special.length).map((p, i) => ({ key: `r${i}`, emoji: ["🥈", "🥉", "🏅"][i], label: `${i + 2}위`, a: p.a, b: p.b, value: `서로 답장 ${ko(p.n)}번` }));
  return [...next, ...special];
}

const NICE = [1, 2, 5];

/** 점 하나가 메시지 몇 개인지. 점이 max개를 넘지 않는 가장 작은 1·2·5·10·20·50… */
export function perDot(total: number, max: number): number {
  for (let unit = 1; ; unit *= 10) for (const n of NICE) if (total / (n * unit) <= max) return n * unit;
}

/** 뜨거웠던 날이 대화한 날 평균의 몇 배인지("2.8배"). 1.5배가 안 되면 말할 거리가 아니라 null */
export function busiestTimes(r: Pick<Recap, "busiest" | "total" | "activeDays">): string | null {
  const times = r.busiest.count / (r.total / r.activeDays);
  if (times < 1.5) return null;
  return `${times >= 10 ? Math.round(times).toLocaleString("ko-KR") : times.toFixed(1).replace(/\.0$/, "")}배`;
}

/** 이달의 수다왕을 가장 많이 한 사람과 달 수. 같으면 올해 순위가 앞인 사람 */
export function topMonthKing(r: Pick<Recap, "monthKings" | "ranking">): { name: string; months: number; all: boolean } {
  const wins = new Map<string, number>();
  for (const k of r.monthKings) wins.set(k.name, (wins.get(k.name) ?? 0) + 1);
  const best = r.ranking.reduce((a, x) => ((wins.get(x.name) ?? 0) > (wins.get(a) ?? 0) ? x.name : a), r.ranking[0].name);
  const months = wins.get(best) ?? 0;
  return { name: best, months, all: months === r.monthKings.length };
}

/** 순위 장면의 줄: 위에서 top명, 나머지는 '그 밖 N명' 한 줄로 합친다(한 명만 남으면 합치지 않는다) */
export function deckRanking(r: Pick<Recap, "ranking">, top = 5): { name: string; count: number; share: number; rest: boolean }[] {
  const all = r.ranking.map((x) => ({ ...x, rest: false }));
  if (all.length <= top + 1) return all;
  const others = all.slice(top);
  const sum = (key: "count" | "share") => others.reduce((n, x) => n + x[key], 0);
  return [...all.slice(0, top), { name: `그 밖 ${others.length}명`, count: sum("count"), share: sum("share"), rest: true }];
}

/** 글자 폭 어림(em): 한글·이모지 1, 그 밖(영문·숫자·빈칸) 0.62. 이름을 화면 폭에 맞춰 키울 때 쓴다 */
export function textUnits(text: string): number {
  return [...text].reduce((n, ch) => n + (/[\u0020-\u024f]/.test(ch) ? 0.62 : 1), 0);
}

/** 칭호 카드의 큰 글자와 작은 글자. 단톡 "민지 · 대화 시작의 45%" → [민지, 대화 시작의 45%], 1:1 "민지 45% vs 철수 30%" → [민지, 그대로] */
export function titleFace(card: { winner: string; value: string }): [name: string, detail: string] {
  const solo = `${card.winner} · `;
  if (card.value.startsWith(solo)) return [card.winner, card.value.slice(solo.length)];
  const at = card.value.includes(" ↔ ") ? card.value.lastIndexOf(" · ") : -1;
  return at > 0 ? [card.value.slice(0, at), card.value.slice(at + 3)] : [card.winner, card.value];
}
