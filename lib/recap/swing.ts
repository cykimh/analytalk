// 떡상·잠수(v4.4, 2026-12-23 사용자: "추천 세 개 넣기"): 상반기(1~6월)와 하반기(7~12월)에 사람마다 얼마나 떠들었는지 견준다. 달마다 센 수만 써서 예전 결산에도 나온다.
// 두 반기의 기록 길이가 달라도 되게 횟수가 아니라 비중(그 반기 메시지에서 차지한 비율)과 하루 평균으로 견준다. 크게 달라진 사람이 없으면 null이라 장면이 빠진다
export const SWING_RULES = {
  /** 반기마다 기록이 있는 날과 메시지 하한 */
  minDays: 30,
  minMessages: 100,
  /** 떡상: 순위가 오른 사람은 비중이 이만큼(%p) 늘면 되고, 순위가 그대로면 더 많이, 배수로도 늘어야 한다 */
  climbPoints: 0.02,
  points: 0.03,
  times: 1.2,
  /** 잠수: 상반기 메시지·비중 하한과, 하루 평균이 줄어든 비율. 방이 다 같이 조용해진 것과 가르려고 비중도 이만큼은 줄어야 한다 */
  divedMin: 50,
  divedShare: 0.03,
  drop: 0.3,
  shrunk: 0.85,
} as const;

export interface SwingRow {
  name: string;
  /** 반기마다 메시지 수와 순위(한마디도 없으면 null), 비중, 하루 평균 */
  counts: [number, number];
  ranks: [number | null, number | null];
  shares: [number, number];
  perDay: [number, number];
}
export interface Swing {
  /** 하반기에 가장 치고 올라온 사람 */
  up: SwingRow | null;
  /** 하반기에 방보다 더 조용해진 사람 중 말수가 가장 줄어든 사람. drop = 하루 평균이 줄어든 비율(0~1) */
  down: (SwingRow & { drop: number }) | null;
  /** 하반기 순위 차례로 모두(하반기에 없던 사람은 상반기 순위 차례로 뒤에) */
  rows: SwingRow[];
}

type Half = { counts: Readonly<Record<string, number>>; days: number };

/** order: 그해 순위(같은 수일 때의 차례) */
export function halfSwing(first: Half, second: Half, order: readonly string[]): Swing | null {
  const R = SWING_RULES;
  const halves = [first, second] as const;
  const totals = halves.map((h) => order.reduce((n, name) => n + (h.counts[name] ?? 0), 0));
  if (halves.some((h) => h.days < R.minDays) || totals.some((n) => n < R.minMessages)) return null;
  const places = halves.map((h) => {
    const ranked = order.filter((name) => (h.counts[name] ?? 0) > 0).sort((a, b) => h.counts[b] - h.counts[a] || order.indexOf(a) - order.indexOf(b));
    return new Map(ranked.map((name, i) => [name, i + 1]));
  });
  const both = <T>(f: (i: 0 | 1) => T): [T, T] => [f(0), f(1)];
  const last = order.length + 1;
  const rows = order
    .map((name): SwingRow => ({
      name,
      counts: both((i) => halves[i].counts[name] ?? 0),
      ranks: both((i) => places[i].get(name) ?? null),
      shares: both((i) => (halves[i].counts[name] ?? 0) / totals[i]),
      perDay: both((i) => (halves[i].counts[name] ?? 0) / halves[i].days),
    }))
    .sort((a, b) => (a.ranks[1] ?? last) - (b.ranks[1] ?? last) || (a.ranks[0] ?? last) - (b.ranks[0] ?? last));

  const points = (x: SwingRow) => x.shares[1] - x.shares[0];
  // 하반기에 나타난 사람은 3위 안에 들었을 때만 순위가 오른 것으로 친다
  const climbed = (x: SwingRow) => x.ranks[1] !== null && x.ranks[1] < (x.ranks[0] ?? 4);
  const up = rows
    .filter((x) => (climbed(x) ? points(x) >= R.climbPoints : points(x) >= R.points && x.shares[1] >= x.shares[0] * R.times))
    .sort((a, b) => Number(climbed(b)) - Number(climbed(a)) || points(b) - points(a))[0];
  const down = rows
    .filter((x) => x.counts[0] >= R.divedMin && x.shares[0] >= R.divedShare)
    .map((x) => ({ ...x, drop: 1 - x.perDay[1] / x.perDay[0] }))
    .filter((x) => x.drop >= R.drop && x.shares[1] <= x.shares[0] * R.shrunk)
    .sort((a, b) => b.drop - a.drop)[0];
  return up || down ? { up: up ?? null, down: down ?? null, rows } : null;
}

/** 하루 평균: 10개부터는 반올림, 그 아래는 소수 한 자리("0.4개") */
export const perDayText = (n: number) => `${n >= 10 ? Math.round(n).toLocaleString("ko-KR") : (Math.round(n * 10) / 10).toLocaleString("ko-KR")}개`;

/** 떡상한 사람의 두 줄: [순위, 비중] */
export function upLines(x: SwingRow): [string, string] {
  const share = `메시지 비중 ${pct(x.shares[0])}에서 ${pct(x.shares[1])}로`;
  if (x.ranks[0] === null) return [`하반기에 나타나 바로 ${x.ranks[1]}위`, share];
  return [x.ranks[0] === x.ranks[1] ? `${x.ranks[1]}위 자리에서 몸집을 키웠다` : `${x.ranks[0]}위에서 ${x.ranks[1]}위로`, share];
}

/** 잠수한 사람의 두 줄: [줄어든 비율, 하루 평균] */
export function downLines(x: SwingRow & { drop: number }): [string, string] {
  if (x.counts[1] === 0) return ["하반기엔 한마디도 없었다", `상반기엔 하루 ${perDayText(x.perDay[0])}씩`];
  return [`말수가 ${pct(x.drop)} 줄었다`, `하루 ${perDayText(x.perDay[0])}에서 ${perDayText(x.perDay[1])}로`];
}

const pct = (v: number) => (v > 0 && v < 0.005 ? "1% 미만" : `${Math.round(v * 100)}%`);
