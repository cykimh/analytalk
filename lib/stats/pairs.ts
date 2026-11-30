// 단짝 지도(v3.3): 누가 누구에게 가장 많이 답해 주는지. AI 비용 없음. 브라우저 Worker의 computeStats가 쓰는 순수 함수다.
// 답장 = A의 메시지 바로 다음 메시지가 다른 사람 B의 것이고 REPLY_PAIR_MS 안. replyPairs[A][B] = B가 A에게 답한 횟수(순서쌍).
// 짝(A, B)의 점수 = replyPairs[A][B] + replyPairs[B][A]
export const REPLY_PAIR_MS = 10 * 60_000;

export const PAIR_RULES = {
  /** 저장: 보낸 사람(A)마다 가장 많이 답을 받은 상대 수 */
  perPerson: 8,
  /** 저장: 이 횟수 미만의 순서쌍은 버린다 */
  minStored: 2,
  /** 베프 페어: 서로 답장 합계 하한 */
  minPair: 10,
  /** 단짝 지도의 한 줄: 횟수 하한 */
  minRow: 3,
} as const;

export type ReplyPairs = Record<string, Record<string, number>>;

/** 정렬된 메시지(발신자·시각)에서 순서쌍 횟수를 센다. 사람마다 상위 PAIR_RULES.perPerson명만 남긴다 */
export function countReplyPairs(msgs: readonly { sender: string; ts: number }[]): ReplyPairs {
  const full: ReplyPairs = {};
  for (let i = 1; i < msgs.length; i++) {
    const a = msgs[i - 1];
    const b = msgs[i];
    if (a.sender === b.sender || b.ts - a.ts >= REPLY_PAIR_MS) continue;
    const row = (full[a.sender] ??= {});
    row[b.sender] = (row[b.sender] ?? 0) + 1;
  }
  const out: ReplyPairs = {};
  for (const [a, row] of Object.entries(full)) {
    const top = Object.entries(row)
      .filter(([, n]) => n >= PAIR_RULES.minStored)
      .sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))
      .slice(0, PAIR_RULES.perPerson);
    if (top.length > 0) out[a] = Object.fromEntries(top);
  }
  return out;
}

/** 서로 답장이 가장 많은 두 사람(점수 동률은 이름 순). 하한 미만이면 null */
export function bestPair(pairs: ReplyPairs | undefined): { a: string; b: string; n: number } | null {
  const sums = new Map<string, { a: string; b: string; n: number }>();
  for (const [a, row] of Object.entries(pairs ?? {})) {
    for (const [b, n] of Object.entries(row)) {
      const [x, y] = a < b ? [a, b] : [b, a];
      const key = `${x}\u0000${y}`;
      const cur = sums.get(key) ?? { a: x, b: y, n: 0 };
      cur.n += n;
      sums.set(key, cur);
    }
  }
  const best = [...sums.values()].sort((p, q) => q.n - p.n || (p.a < q.a ? -1 : p.a > q.a ? 1 : p.b < q.b ? -1 : 1))[0];
  return best && best.n >= PAIR_RULES.minPair ? best : null;
}

/** 사람마다 '가장 많이 답해 주는 사람'(replyPairs[나][상대]가 가장 큰 상대, 동률은 이름 순). people 순서대로, 하한 미만은 뺀다 */
export function partnerRows(pairs: ReplyPairs | undefined, people: readonly string[]): { name: string; partner: string; n: number }[] {
  return people.flatMap((name) => {
    const top = Object.entries(pairs?.[name] ?? {}).sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))[0];
    return top && top[1] >= PAIR_RULES.minRow ? [{ name, partner: top[0], n: top[1] }] : [];
  });
}
