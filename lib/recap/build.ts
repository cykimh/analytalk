// 연말결산(v4.0, 2026-12-22 사용자: "연말결산이랑 올해 recap 으로 공유할 수 있게해줘"). 공유 링크·데모·대화 홈·무료 체험의 결산 화면이 쓴다.
// 이미 있는 통계(ChatStats)만으로 코드가 한 해를 다시 센다: AI 호출·DB·새 데이터가 없고, 결산 전에 만든 리포트에도 바로 붙는다.
// 여러 해가 든 통계에서는 날짜·달로 나뉜 값(dailyCounts·monthly.count)만 한 해로 정확히 자를 수 있다. 시간대·칭호는 해를 나눌 수 없어서
// 통계 전체가 그 한 해이거나(올해만 리포트) 그 해만 따로 센 통계(무료 체험의 yearStats, v4.2부터 만든 대화의 stats.yearOnly)가 있을 때만 넣는다. 어림한 값은 싣지 않는다.
// 재미 순위(v4.2 fun)는 그런 통계가 없으면 방 전체 기간으로 세고 whole로 알린다(화면이 "전체 기간"이라고 밝힌다).
// 어느 해인지는 시계가 아니라 마지막 메시지 날짜로 정한다(같은 링크는 언제 열어도 같은 결산): 10~12월이면 그해, 1~2월이면 지난해, 그 밖에는 없다
import type { StoredRecap } from "@/lib/llm/schema";
import type { ChatStats, YearStats } from "@/lib/stats/compute";
import { peakHour } from "@/lib/stats/quips";
import { type TitleCard, titleCards } from "@/lib/stats/titles";
import { type RecapFun, recapFun } from "./fun";
import { type RoomType, roomType } from "./room";
import { halfSwing, type Swing } from "./swing";

export const RECAP_RULES = {
  /** 그해 메시지가 이보다 적으면 결산을 만들지 않는다 */
  minMessages: 30,
  minPeople: 2,
} as const;

export interface Recap {
  year: number;
  /** 그해 첫·마지막으로 대화한 날 YYYY-MM-DD */
  from: string;
  to: string;
  total: number;
  /** 메시지가 하나라도 있던 날 수 */
  activeDays: number;
  /** 대화한 날 하루 평균(반올림) */
  perActiveDay: number;
  busiest: { date: string; count: number };
  /** 1~12월. 대화 기록이 시작하기 전이거나 아직 오지 않은 달은 null(0개인 달과 다르다) */
  months: (number | null)[];
  topMonth: { month: number; count: number };
  /** 그해 안에서 하루도 안 거르고 이어진 가장 긴 구간 */
  streak: { days: number; from: string; to: string };
  /** 메시지 많은 순(동률은 이름 순), 그해 말한 사람 모두 */
  ranking: { name: string; count: number; share: number }[];
  /** 대화가 있던 달마다 가장 많이 말한 사람 */
  monthKings: { month: number; name: string; count: number }[];
  /** 지난해 같은 기간과 견주기. 지난해 1월 1일보다 앞부터 기록이 있을 때만(방이 중간에 생겼으면 견줄 수 없다) */
  lastYear: { before: number; now: number; until: string } | null;
  /** 가장 말이 많은 시각(0~23). 한 해만 센 통계가 있을 때만 */
  topHour: number | null;
  /** '누가 더 ___?' 칭호. 한 해만 센 통계가 있을 때만(없으면 빈 목록) */
  titles: TitleCard[];
  // ── v4.1 넘겨 보는 결산(components/recap/RecapDeck)이 쓰는 것
  /** 1~12월 × 1일부터 그달 끝 날까지. 기록이 시작하기 전이거나 아직 오지 않은 날은 null */
  calendar: (number | null)[][];
  /** 시각(0~23)마다 메시지 수. topHour와 같은 조건 */
  hours: number[] | null;
  /** v4.2 재미 순위: 베스트 커플·사랑의 작대기·티키타카·웃음 타율·말 영수증·이색 시상식(lib/recap/fun) */
  fun: RecapFun;
  // ── v4.4
  /** 우리 방 유형: "새벽 폭주형 칼답방"(lib/recap/room) */
  room: RoomType;
  /** 떡상·잠수: 상반기와 하반기 견주기(lib/recap/swing). 크게 달라진 사람이 없으면 null */
  swing: Swing | null;
  // ── v4.5
  /** AI가 쓴 장면(사건·한마디·상·예언). 통계에는 없고, 리포트가 있는 화면이 lib/recap/ai의 withAi로 붙인다 */
  ai: StoredRecap | null;
}

/** 마지막 메시지 날짜(KST YYYY-MM-DD)로 결산할 해: 10~12월이면 그해, 1~2월이면 지난해, 그 밖에는 null */
export function recapYearOf(lastDay: string): number | null {
  const year = Number(lastDay.slice(0, 4));
  const month = Number(lastDay.slice(5, 7));
  if (!Number.isInteger(year) || !Number.isInteger(month)) return null;
  if (month >= 10) return year;
  return month <= 2 && month >= 1 ? year - 1 : null;
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000;

/** 날짜 순 목록에서 가장 긴 연속 구간(같은 길이면 먼저 나온 것) */
function longestRun(days: readonly string[]): Recap["streak"] {
  let best = { days: 1, from: days[0], to: days[0] };
  let start = 0;
  for (let i = 1; i <= days.length; i++) {
    if (i < days.length && dayNumber(days[i]) - dayNumber(days[i - 1]) === 1) continue;
    if (i - start > best.days) best = { days: i - start, from: days[start], to: days[i - 1] };
    start = i;
  }
  return best;
}

/** 통계 전체가 그 한 해에 들어 있나 */
const onlyIn = (year: number, stats: Pick<ChatStats, "dailyCounts">) => Object.keys(stats.dailyCounts).every((d) => d.startsWith(`${year}-`));

/**
 * 한 해 결산. year를 주지 않으면 마지막 메시지 날짜로 정한다(recapYearOf). 철이 아니거나 그해 메시지·사람이 모자라면 null.
 * yearStats: 그 해 메시지만으로 다시 센 통계(원본 메시지가 있는 무료 체험만 만들 수 있다)
 */
export function buildRecap(stats: ChatStats, opts: { year?: number; yearStats?: ChatStats } = {}): Recap | null {
  const all = Object.keys(stats.dailyCounts).filter((d) => stats.dailyCounts[d] > 0).sort();
  if (all.length === 0) return null;
  // 한 해만 센 통계(올해만 리포트)는 대화 전체의 첫·마지막 날짜를 따로 갖고 있다
  const first = stats.wholeSpan?.start ?? all[0];
  const last = stats.wholeSpan?.end ?? all[all.length - 1];
  const year = opts.year ?? recapYearOf(last);
  if (year === null) return null;

  const days = all.filter((d) => d.startsWith(`${year}-`));
  const total = sum(days.map((d) => stats.dailyCounts[d]));
  const people = new Map<string, number>();
  const monthCounts = new Map<number, Record<string, number>>();
  for (const [key, m] of Object.entries(stats.monthly)) {
    if (!key.startsWith(`${year}-`)) continue;
    monthCounts.set(Number(key.slice(5, 7)), m.count);
    for (const [name, n] of Object.entries(m.count)) if (n > 0) people.set(name, (people.get(name) ?? 0) + n);
  }
  if (total < RECAP_RULES.minMessages || people.size < RECAP_RULES.minPeople) return null;

  const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const ranking = [...people]
    .sort(([a, x], [b, y]) => y - x || byName(a, b))
    .map(([name, count]) => ({ name, count, share: count / total }));

  let busiest = { date: days[0], count: 0 };
  for (const d of days) if (stats.dailyCounts[d] > busiest.count) busiest = { date: d, count: stats.dailyCounts[d] };

  const lastMonth = last.startsWith(`${year}-`) ? Number(last.slice(5, 7)) : 12;
  const firstMonth = first.startsWith(`${year}-`) ? Number(first.slice(5, 7)) : 1;
  const months = Array.from({ length: 12 }, (_, i) =>
    i + 1 < firstMonth || i + 1 > lastMonth ? null : sum(Object.values(monthCounts.get(i + 1) ?? {})),
  );
  let topMonth = { month: firstMonth, count: 0 };
  months.forEach((n, i) => {
    if (n !== null && n > topMonth.count) topMonth = { month: i + 1, count: n };
  });

  // 같은 수면 그해 전체로 더 많이 말한 사람(ranking 순서)
  const monthKings = months.flatMap((n, i) => {
    if (!n) return [];
    const counts = monthCounts.get(i + 1)!;
    let king = ranking[0];
    let most = -1;
    for (const r of ranking) {
      const c = counts[r.name] ?? 0;
      if (c > most) [king, most] = [r, c];
    }
    return [{ month: i + 1, name: king.name, count: most }];
  });

  // 지난해 같은 기간: 올해가 끝났으면(다음 해 메시지가 있으면) 한 해 전체, 아니면 마지막 메시지 날짜까지
  const until = last.startsWith(`${year}-`) ? last.slice(5) : "12-31";
  const before = first < `${year - 1}-01-01` ? sum(all.filter((d) => d.startsWith(`${year - 1}-`) && d.slice(5) <= until).map((d) => stats.dailyCounts[d])) : 0;

  const exact: YearStats | null = opts.yearStats ?? (onlyIn(year, stats) ? stats : stats.yearOnly?.year === year ? stats.yearOnly : null);
  const fun = recapFun(exact ?? stats, ranking.map((x) => x.name), exact === null);
  const calendar = Array.from({ length: 12 }, (_, m) =>
    Array.from({ length: new Date(Date.UTC(year, m + 1, 0)).getUTCDate() }, (_, d) => {
      const day = `${year}-${String(m + 1).padStart(2, "0")}-${String(d + 1).padStart(2, "0")}`;
      return day < first || day > last ? null : (stats.dailyCounts[day] ?? 0);
    }),
  );
  const recorded = calendar.map((m) => m.filter((n) => n !== null).length);
  const half = (from: number) => {
    const counts: Record<string, number> = {};
    for (let m = from; m < from + 6; m++) for (const [name, n] of Object.entries(monthCounts.get(m + 1) ?? {})) counts[name] = (counts[name] ?? 0) + n;
    return { counts, days: sum(recorded.slice(from, from + 6)) };
  };
  const hours = exact ? Array.from({ length: 24 }, (_, h) => exact.hourHistogram[h] ?? 0) : null;
  return {
    year,
    from: days[0],
    to: days[days.length - 1],
    total,
    activeDays: days.length,
    perActiveDay: Math.round(total / days.length),
    busiest,
    months,
    topMonth,
    streak: longestRun(days),
    ranking,
    monthKings,
    lastYear: before > 0 ? { before, now: total, until } : null,
    topHour: exact ? peakHour(exact.hourHistogram) : null,
    // 커플 순위가 있으면 같은 두 사람인 '베프 페어' 칭호는 뺀다
    titles: exact ? titleCards(exact).filter((c) => c.key !== "bff" || fun.couples.length === 0) : [],
    calendar,
    hours,
    fun,
    room: roomType({
      hours,
      replyMs: exact?.replyMedianAll ?? null,
      total,
      weekend: sum(days.filter((d) => new Date(`${d}T00:00:00Z`).getUTCDay() % 6 === 0).map((d) => stats.dailyCounts[d])),
      busiest: busiest.count,
      activeDays: days.length,
      recordedDays: sum(recorded),
    }),
    swing: halfSwing(half(0), half(6), ranking.map((x) => x.name)),
    ai: null,
  };
}

/** 결산 제목(이름 없음): "2026 우리 방 결산", 1:1이면 "2026 우리 둘 결산" */
export const recapTitle = (year: number, concept: "group" | "couple") => `${year} ${concept === "couple" ? "우리 둘" : "우리 방"} 결산`;

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"] as const;
/** "2026-07-19" → "7월 19일" */
export const shortDay = (day: string) => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8, 10))}일`;
/** "2026-07-19" → "7월 19일 일요일" */
export const dayWithWeekday = (day: string) => `${shortDay(day)} ${WEEKDAY[new Date(`${day}T00:00:00Z`).getUTCDay()]}요일`;

/** 이어진 날 수의 한 줄(고정 문구) */
export function streakQuip(days: number): string {
  if (days >= 100) return "계절이 바뀌도록 하루도 안 쉬었다";
  if (days >= 30) return "한 달 내내 출석 도장";
  if (days >= 7) return "일주일은 거뜬한 사이";
  return "쉬엄쉬엄 떠든 한 해";
}

/** 지난해와 견준 변화율(%, 반올림)과 큰 글자·한 줄 */
export function yearChange(l: { before: number; now: number }): { pct: number; headline: string; text: string } {
  const pct = Math.round(((l.now - l.before) / l.before) * 100);
  const headline = l.now === l.before ? "작년과 똑같다" : pct === 0 ? "작년과 거의 같다" : `${Math.abs(pct)}% ${pct > 0 ? "늘었다" : "줄었다"}`;
  return { pct, headline, text: pct >= 15 ? "작년보다 더 떠들었다" : pct <= -15 ? "작년보다 조용했던 한 해" : "작년만큼 꾸준했다" };
}
