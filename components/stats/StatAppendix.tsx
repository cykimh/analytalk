// 숫자 부록(v2.9, v3.3 보강, v3.4 그래프): 리포트 끝(마무리 뒤)에 대화 지분·읽씹 리포트·대화 버릇·호칭 지도·단짝 지도·월별 키워드·자주 쓰는 단어 TOP 10을 종이 카드로 쌓는다(#report-capture 안, 버튼 없음).
// 값은 lib/stats/details가 통계로 만든다. 예전 통계(필드 없음)는 빈 목록이라 그 카드를 빼고, 모두 없으면 부록을 그리지 않는다.
// v3.3: 모든 멤버(최대 20명)를 휴대폰에서도 보인다. 대화 버릇 표는 줄 = 사람, 칸 = 버릇(짧은 기호 머리, 칸 이름은 title·aria-label)이라 사람이 늘면 세로로만 늘어난다.
// 호칭·단짝·월별 키워드는 한 줄씩 쌓는 목록이다(가로 스크롤 없음). 월별 키워드가 12달을 넘으면 연도마다 한 줄("2024 · 1월 대전 · 6월 방어")로 묶는다
// v3.4 그래프: 맨 앞에 대화 지분 막대, 읽씹 리포트·단짝 지도는 글 줄 아래 사람 색 막대(MeterBar), 대화 버릇 표는 칸마다 크레파스 단계 색(진할수록 많이)
import { Sticker } from "@/components/scrap/Sticker";
import { formatCount } from "@/components/stats/format";
import type { ChatStats } from "@/lib/stats/compute";
import {
  habitTable,
  KEYWORD_GROUP_FROM,
  keywordRows,
  keywordYears,
  nicknameCardRows,
  partnerCardRows,
  shareRows,
  unansweredRows,
  wordRows,
} from "@/lib/stats/details";
import { ChartCard, CRAYON_SEQUENTIAL, MeterBar, personColor } from "./charts";

/** 부록에 그릴 카드가 하나라도 있는지(ReportView가 PC 두 칸의 줄 수를 셀 때 쓴다) */
export const hasStatAppendix = (stats: ChatStats) =>
  shareRows(stats).length +
    unansweredRows(stats).length +
    habitTable(stats).rows.length +
    nicknameCardRows(stats).length +
    partnerCardRows(stats).length +
    keywordRows(stats).length +
    wordRows(stats).length >
  0;

export function StatAppendix({ stats }: { stats: ChatStats }) {
  const shares = shareRows(stats);
  const unanswered = unansweredRows(stats);
  const habits = habitTable(stats);
  const nicknames = nicknameCardRows(stats);
  const partners = partnerCardRows(stats);
  const keywords = keywordRows(stats);
  const words = wordRows(stats);
  if (!hasStatAppendix(stats)) return null;
  const color = personColor(stats);
  return (
    <section aria-labelledby="report-appendix" className="grid min-w-0 grid-cols-1 gap-3">
      <p id="report-appendix" className="flex items-center gap-3 px-1 text-[0.875rem] font-bold text-ink-soft">
        부록 · 숫자로 본 이 방
        <span aria-hidden className="h-px flex-1 bg-ink/15" />
      </p>
      <div className="grid min-w-0 grid-cols-1 gap-4">
        {shares.length > 0 && (
          <ChartCard look="scrap" title="대화 지분" note="누가 얼마나 말했는지예요. 전체 메시지 가운데 그 사람 몫이고, 막대는 1위를 끝까지 채운 길이예요.">
            <ul role="list" className="grid gap-2.5">
              {shares.map((r) => (
                <li key={r.name} className="grid min-w-0 gap-1 text-base">
                  <span className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2">
                    <span className="min-w-0 font-bold wrap-anywhere">{r.name}</span>
                    <span className="shrink-0 tabular-nums text-ink-soft">
                      {r.share} · {formatCount(r.count)}개
                    </span>
                  </span>
                  <MeterBar ratio={r.bar} color={color(r.name)} />
                </li>
              ))}
            </ul>
          </ChartCard>
        )}
        {unanswered.length > 0 && (
          <ChartCard look="scrap" title="읽씹 리포트" note="한 사람이 이어 보낸 메시지(차례) 뒤 6시간 안에 아무도 답하지 않은 횟수예요. 막대는 답 못 받은 비율이에요.">
            <ul role="list" className="grid gap-3">
              {unanswered.map((r) => (
                <li key={r.name} className="grid min-w-0 gap-0.5 text-base">
                  <span className="font-bold wrap-anywhere">{r.name}</span>
                  <span className="tabular-nums">
                    답 못 받은 차례 {formatCount(r.ignored)}번 / {formatCount(r.turns)}번({r.rate})
                  </span>
                  <MeterBar ratio={r.bar} color={color(r.name)} className="my-0.5" />
                  <span className="text-ink-soft tabular-nums">
                    가장 오래 기다림 {r.maxWait} · 연속 최대 {formatCount(r.maxStreak)}번
                  </span>
                </li>
              ))}
            </ul>
          </ChartCard>
        )}
        {habits.rows.length > 0 && (
          <ChartCard
            look="scrap"
            title="대화 버릇"
            note="숫자는 %예요. 글 메시지 가운데 그 버릇이 든 비율이고, 이모티콘만 전체 메시지 가운데 비율이에요. 칸 색이 진할수록 많이 쓰고, 굵은 칸이 그 버릇 1위예요."
          >
            <p className="mb-2 text-[0.875rem] leading-relaxed text-ink-soft">
              {habits.columns.map((c, i) => (
                <span key={c.key}>
                  {i > 0 && " · "}
                  <b className="font-bold text-ink">{c.symbol}</b> {c.name}
                </span>
              ))}
            </p>
            <table className="w-full table-fixed border-collapse text-[0.875rem] tabular-nums">
              <thead>
                <tr className="border-b border-ink/15">
                  <th scope="col" className="w-[28%] py-1.5 pr-1 text-left font-normal text-ink-soft">
                    <span className="sr-only">이름</span>
                  </th>
                  {habits.columns.map((c) => (
                    <th key={c.key} scope="col" title={c.name} aria-label={c.name} className="px-0.5 py-1.5 text-right text-[0.8125rem] font-bold wrap-anywhere">
                      {c.symbol}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {habits.rows.map((row, r) => (
                  <tr key={row.name} className="border-b border-ink/10 last:border-b-0">
                    <th scope="row" className="py-1.5 pr-1 text-left text-[0.9375rem] font-bold wrap-anywhere">
                      {row.name}
                    </th>
                    {/* 칸 색은 그 버릇 1위에 견준 단계(진한 칸 위에서도 4.5:1이 넘게 글자는 모두 잉크색) */}
                    {row.values.map((v, i) => (
                      <td
                        key={habits.columns[i].key}
                        className={habits.tops[i] === r ? "px-0.5 py-1.5 text-right font-bold" : "px-0.5 py-1.5 text-right"}
                        style={row.levels[i] > 0 ? { backgroundColor: CRAYON_SEQUENTIAL[row.levels[i]] } : undefined}
                      >
                        {v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </ChartCard>
        )}
        {nicknames.length > 0 && (
          <ChartCard look="scrap" title="호칭 지도" note="누가 누구를 어떻게 부르는지예요. 많이 쓴 별명과 횟수예요.">
            <ul role="list" className="grid gap-3">
              {nicknames.map((r) => (
                <li key={r.name} className="grid gap-0.5 text-base">
                  <span className="font-bold wrap-anywhere">{r.name} →</span>
                  {r.targets.map((t) => (
                    <span key={t.target} className="pl-3 wrap-anywhere">
                      <b className="font-bold">{t.target}</b>{" "}
                      {t.terms.map(([term, n], i) => (
                        <span key={term} className="tabular-nums">
                          {i > 0 && " · "}&lsquo;{term}&rsquo; {formatCount(n)}
                        </span>
                      ))}
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          </ChartCard>
        )}
        {partners.length > 0 && (
          <ChartCard look="scrap" title="단짝 지도" note="이 사람이 말하면 바로 답해 주는 사람이에요. 10분 안에 답한 횟수이고, 막대는 가장 많은 횟수를 끝까지 채운 길이예요.">
            <ul role="list" className="grid gap-2.5">
              {partners.map((r) => (
                <li key={r.name} className="grid min-w-0 gap-1 text-base">
                  <span className="wrap-anywhere">
                    <span className="font-bold">{r.name}</span>에게 가장 많이 답해 주는 사람 <span className="font-bold">{r.partner}</span>{" "}
                    <span className="tabular-nums">{formatCount(r.n)}번</span>
                  </span>
                  <MeterBar ratio={r.bar} color={color(r.partner)} />
                </li>
              ))}
            </ul>
          </ChartCard>
        )}
        {keywords.length > 0 && (
          <ChartCard look="scrap" title="월별 키워드" note="그 달에 유난히 많이 나온 말이에요. 달마다 하나예요.">
            {keywords.length > KEYWORD_GROUP_FROM ? (
              <ol role="list" className="grid gap-2">
                {keywordYears(stats).map((y) => (
                  <li key={y.year} className="min-w-0 text-base leading-relaxed wrap-anywhere">
                    <span className="font-bold tabular-nums">{y.year}</span>
                    {y.months.map((m) => (
                      <span key={m.month}>
                        <span aria-hidden className="text-ink-soft">
                          {" · "}
                        </span>
                        {/* "N월 단어"를 한 덩어리로: 줄은 ' · ' 사이에서만 바뀐다(아주 긴 단어만 덩어리 안에서 꺾인다) */}
                        <span className="inline-block max-w-full">
                          <span className="tabular-nums text-ink-soft">{m.month}월</span> <span className="font-bold">{m.word}</span>
                        </span>
                      </span>
                    ))}
                  </li>
                ))}
              </ol>
            ) : (
              <ol role="list" className="grid gap-1.5">
                {keywords.map((k) => (
                  <li key={k.label} className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-base">
                    <span className="shrink-0 tabular-nums text-ink-soft">{k.label}</span>
                    <span className="font-bold wrap-anywhere">{k.word}</span>
                    <span className="text-[0.875rem] text-ink-soft tabular-nums">{formatCount(k.count)}번</span>
                  </li>
                ))}
              </ol>
            )}
          </ChartCard>
        )}
        {words.length > 0 && (
          <ChartCard look="scrap" title="자주 쓰는 단어 TOP 10" note="두 번 이상 쓴 두 글자 이상 단어예요. 흔한 말·조사·웃음·별명은 뺐어요.">
            <div className="grid gap-4">
              {words.map((w) => (
                <div key={w.name} className="grid gap-1.5">
                  <p className="text-base font-bold wrap-anywhere">{w.name}</p>
                  <ol className="flex min-w-0 flex-wrap gap-1.5">
                    {w.words.map(([word, n]) => (
                      <li key={word} className="min-w-0">
                        <Sticker className="tabular-nums">
                          {word} <span className="text-ink-soft">{formatCount(n)}</span>
                        </Sticker>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          </ChartCard>
        )}
      </div>
    </section>
  );
}
