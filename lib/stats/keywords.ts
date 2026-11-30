// 월별 키워드 연대기(v3.3): 달마다(KST) 그 달에 유난히 많이 나온 단어 하나. AI 비용 없음. 브라우저 Worker의 computeStats가 쓰는 순수 함수다.
// lift = (그 달 비율) / (전체 비율). 그 달 횟수 ≥ minCount, lift ≥ minLift, 서로 다른 보낸 사람 ≥ minSenders인 단어 중 lift가 가장 큰 것(동률은 횟수·가나다)
export const KEYWORD_RULES = {
  /** v3.3: 24 → 60(분석 기간 최근 60개월과 같다. 화면은 12달을 넘으면 연도별 한 줄로 묶는다) */
  maxMonths: 60,
  minCount: 5,
  minLift: 2,
  minSenders: 2,
} as const;

export interface MonthKeyword {
  month: string;
  word: string;
  count: number;
}

export interface MonthWordStat {
  n: number;
  senders: Set<string>;
}

/**
 * @param months 달("YYYY-MM") → 단어 → 그 달 횟수·보낸 사람
 * @param totals 단어 → 전체 횟수(전체 기간)
 * @param skip 뺄 단어(멤버 이름·호칭)
 */
export function monthlyKeywords(months: ReadonlyMap<string, ReadonlyMap<string, MonthWordStat>>, totals: ReadonlyMap<string, number>, skip: ReadonlySet<string>): MonthKeyword[] {
  const totalAll = [...totals.values()].reduce((a, b) => a + b, 0);
  const out: MonthKeyword[] = [];
  for (const month of [...months.keys()].sort().slice(-KEYWORD_RULES.maxMonths)) {
    const words = months.get(month)!;
    const monthTotal = [...words.values()].reduce((a, w) => a + w.n, 0);
    let best: { word: string; n: number; lift: number } | null = null;
    for (const [word, w] of words) {
      if (w.n < KEYWORD_RULES.minCount || w.senders.size < KEYWORD_RULES.minSenders || skip.has(word)) continue;
      const lift = w.n / monthTotal / ((totals.get(word) ?? w.n) / totalAll);
      if (lift < KEYWORD_RULES.minLift) continue;
      if (!best || lift > best.lift || (lift === best.lift && (w.n > best.n || (w.n === best.n && word < best.word)))) best = { word, n: w.n, lift };
    }
    if (best) out.push({ month, word: best.word, count: best.n });
  }
  return out;
}
