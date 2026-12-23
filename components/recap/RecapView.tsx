// 연말결산의 카드 보기(v4.0). v4.1부터는 넘겨 보는 결산(RecapDeck)이 먼저 화면을 덮고, 거기서 [카드로 보기]를 누르면 나온다(RecapStage).
// 공유 링크(/s/[token]/recap)·데모·대화 홈(/c/[id]/recap)·무료 체험(/try)이 쓴다. 사람 모두의 순위와 카드별 이미지 저장은 여기에만 있다. 카드 줄: 표지 → 폴라로이드 → 뜨거웠던 날 → 월별 → 수다왕 순위 → 이달의 수다왕 → 떡상과 잠수(v4.4) → 연속 → 작년과 비교 → (한 해만 센 통계면) 시간대
// → 재미 순위(v4.2: 베스트 커플·사랑의 작대기·사람 가리는 칼답(v4.4)·티키타카·웃음 타율·말 영수증) → 칭호 → 이색 시상식 → (AI 리포트가 있으면 v4.5) 올해의 사건·한마디·AI가 주는 상 → 우리 방 유형(v4.4) → (v4.5) 내년 예언 → 한 장 요약. 칭호 묶음을 뺀 카드마다 data-recap-card가 있어 하나씩 이미지로 저장한다(RecapActions). 숫자는 모두 lib/recap/build가 센 것이고, AI가 쓴 글은 v4.5 네 카드뿐이다(표지가 밝힌다).
// 이 화면은 스크랩북 규칙대로 움직임이 없다. 사람 목록은 줄이지 않고 세로로만 늘어난다. 훅이 없어 서버·클라이언트 어디서나 쓴다
import type { ReactNode } from "react";
import { Evidence } from "@/components/episode/Evidence";
import { ChatRoom } from "@/components/scrap/ChatBubble";
import { Highlight } from "@/components/scrap/Highlight";
import { Paper } from "@/components/scrap/Paper";
import { Polaroid, PolaroidStrip } from "@/components/scrap/Polaroid";
import { Sticker } from "@/components/scrap/Sticker";
import { highlightAt, tapeAt } from "@/components/scrap/tilt";
import { Columns, ColumnTicks, MeterBar, PALETTE, personColor } from "@/components/stats/charts";
import { formatCount, formatPercent } from "@/components/stats/format";
import { TitleCards } from "@/components/stats/TitleCards";
import type { StoredRecap } from "@/lib/llm/schema";
import { eventsTitle, orderProphecies, prophecyWho } from "@/lib/recap/ai";
import { arrowHeadline, battingAverage, paceQuip, paceText, rallyQuip } from "@/lib/recap/fun";
import { roomName, roomWord } from "@/lib/recap/room";
import { downLines, perDayText, type Swing, type SwingRow, upLines } from "@/lib/recap/swing";
import { dayWithWeekday, type Recap, recapTitle, shortDay, streakQuip, yearChange } from "@/lib/recap/build";
import type { ChatStats } from "@/lib/stats/compute";
import { hourLabel, messageQuip } from "@/lib/stats/quips";
import { RecapActions } from "./RecapActions";
import { RecapReplay } from "./RecapStage";

export type RecapConcept = "group" | "couple";

/** 카드 하나: 제목(h2, 형광펜) + 큰 글자 한 줄 + 나머지 */
function Card({ id, title, index, big, children }: { id: string; title: string; index: number; big?: ReactNode; children?: ReactNode }) {
  return (
    <Paper as="section" aria-labelledby={`recap-${id}`} data-recap-card={id} className="grid grid-cols-1 gap-3 px-5 py-5">
      <h2 id={`recap-${id}`} className="text-[1.25rem] leading-tight font-bold tracking-tight">
        <Highlight color={highlightAt(index)}>{title}</Highlight>
      </h2>
      {big && <p className="text-[1.625rem] leading-tight font-bold tracking-tight wrap-anywhere">{big}</p>}
      {children}
    </Paper>
  );
}

const Note = ({ children }: { children: ReactNode }) => <p className="text-base text-ink-soft">{children}</p>;

/** 저장할 수 있는 카드(그린 순서). 요약이 맨 앞 버튼이다 */
export function recapCards(r: Recap): { key: string; label: string }[] {
  return [
    { key: "summary", label: "한 장 요약" },
    { key: "busiest", label: "가장 뜨거웠던 날" },
    { key: "months", label: "월별 수다" },
    { key: "ranking", label: "올해의 수다왕" },
    { key: "kings", label: "이달의 수다왕" },
    ...(r.swing ? [{ key: "swing", label: "떡상과 잠수" }] : []),
    { key: "streak", label: "최장 연속" },
    ...(r.lastYear ? [{ key: "lastYear", label: "작년과 비교" }] : []),
    ...(r.topHour !== null ? [{ key: "hour", label: "가장 수다스러운 시간" }] : []),
    ...(r.fun.couples.length > 0 ? [{ key: "couple", label: "베스트 커플" }] : []),
    ...(r.fun.arrows.length > 0 ? [{ key: "arrows", label: "사랑의 작대기" }] : []),
    ...(r.fun.pace.length > 0 ? [{ key: "pace", label: "사람 가리는 칼답" }] : []),
    ...(r.fun.rally ? [{ key: "rally", label: "최장 티키타카" }] : []),
    ...(r.fun.laughs.length > 0 ? [{ key: "laughs", label: "웃음 타율" }] : []),
    ...(r.fun.phrases.length > 0 ? [{ key: "receipt", label: "말 영수증" }] : []),
    ...(r.ai?.events.length ? [{ key: "events", label: "올해의 사건" }] : []),
    ...(r.ai?.lines.length ? [{ key: "quote", label: "올해의 한마디" }] : []),
    ...(r.ai?.awards.length ? [{ key: "prizes", label: "AI가 주는 상" }] : []),
    { key: "room", label: "우리 방 유형" },
    ...(r.ai?.prophecies.length ? [{ key: "prophecy", label: `${r.year + 1}년 예언` }] : []),
  ];
}

function LastYear({ year, value: l }: { year: number; value: NonNullable<Recap["lastYear"]> }) {
  const top = Math.max(l.before, l.now);
  const change = yearChange(l);
  const range = l.until === "12-31" ? "한 해 전체" : `두 해 모두 1월 1일부터 ${shortDay(`${year}-${l.until}`)}까지`;
  return (
    <>
      <ul role="list" className="grid gap-2.5">
        {[
          { label: `${year - 1}년`, n: l.before, color: PALETTE.rest },
          { label: `${year}년`, n: l.now, color: PALETTE.main },
        ].map((row) => (
          <li key={row.label} className="grid gap-1 text-base">
            <span className="flex justify-between gap-2">
              <span>{row.label}</span>
              <span className="text-ink-soft">{formatCount(row.n)}개</span>
            </span>
            <MeterBar ratio={row.n / top} color={row.color} />
          </li>
        ))}
      </ul>
      <Note>
        {change.text}. {range} 센 수예요.
      </Note>
    </>
  );
}

/** 이름·값 한 줄씩(구분선) */
function Rows({ rows }: { rows: { key: string; label: ReactNode; value: ReactNode }[] }) {
  return (
    <ol className="grid divide-y divide-ink/10">
      {rows.map((x) => (
        <li key={x.key} className="flex min-w-0 items-baseline justify-between gap-3 py-2 text-base">
          <span className="min-w-0 font-bold wrap-anywhere">{x.label}</span>
          <span className="shrink-0 text-ink-soft">{x.value}</span>
        </li>
      ))}
    </ol>
  );
}

/** 떡상과 잠수(v4.4): 두 사람의 한 줄과, 모두의 상반기 → 하반기 순위 */
function SwingCard({ value: { up, down, rows } }: { value: Swing }) {
  const place = (n: number | null) => (n === null ? "없음" : `${n}위`);
  const line = (emoji: string, label: string, name: string, [fact, detail]: [string, string]) => (
    <div>
      <p className="text-[1.0625rem] font-bold wrap-anywhere">
        <span aria-hidden>{emoji} </span>
        {label} {name}
      </p>
      <Note>
        {fact}. {detail}
      </Note>
    </div>
  );
  return (
    <Card id="swing" title="떡상과 잠수" index={4}>
      {up && line("🚀", "떡상", up.name, upLines(up))}
      {down && line("🤿", "잠수", down.name, downLines(down))}
      <Rows
        rows={rows.map((x: SwingRow) => ({
          key: x.name,
          label: x.name,
          value: `${place(x.ranks[0])} → ${place(x.ranks[1])}, ${perDayText(x.perDay[0])} → ${perDayText(x.perDay[1])}`,
        }))}
      />
      <Note>왼쪽이 상반기(1~6월), 오른쪽이 하반기예요. 개수는 하루 평균이에요.</Note>
    </Card>
  );
}

/** 재미 순위(v4.2). 넘겨 보는 결산에서 줄인 사람까지 모두 적는다. 낼 자료가 없는 카드는 뺀다 */
function FunCards({ recap: r, color }: { recap: Recap; color: (name: string) => string }) {
  const f = r.fun;
  const [top] = f.couples;
  const whole = f.whole && <Note>올해만이 아니라 방 전체 기간으로 센 값이에요.</Note>;
  return (
    <>
      {top && (
        <Card id="couple" title={f.whole ? "이 방의 베스트 커플" : "올해의 베스트 커플"} index={0} big={`${top.a} ♥ ${top.b}`}>
          <div>
            <Note>
              서로 답장 {formatCount(top.n)}번{top.days !== undefined && `, ${formatCount(top.days)}일 동안`}. 앞사람 말에 10분 안에 답한 횟수예요.
            </Note>
            {whole}
          </div>
          <Rows
            rows={[
              ...f.couples.slice(1).map((p, i) => ({ key: `${i}`, label: `${i + 2}위 ${p.a} ♥ ${p.b}`, value: `${formatCount(p.n)}번` })),
              ...(f.hiddenPair ? [{ key: "hidden", label: `은근 케미 ${f.hiddenPair.a} ♥ ${f.hiddenPair.b}`, value: `말수에 비해 ${f.hiddenPair.times}배` }] : []),
              ...(f.nightPair ? [{ key: "night", label: `새벽 커플 ${f.nightPair.a} ♥ ${f.nightPair.b}`, value: `새벽 답장 ${formatCount(f.nightPair.n)}번` }] : []),
            ]}
          />
        </Card>
      )}
      {f.arrows.length > 0 && (
        <Card id="arrows" title="사랑의 작대기" index={1} big={arrowHeadline(f.arrows)}>
          <div>
            <Note>유독 자주 답장한 사람을 가리켜요. 말 많은 사람에게 답이 몰리는 건 빼고 셌어요.</Note>
            {whole}
          </div>
          <Rows
            rows={f.arrows.map((x) => ({
              key: x.from,
              label: (
                <>
                  <span aria-hidden className="mr-1.5 inline-block size-2.5 rounded-sm align-middle" style={{ backgroundColor: color(x.from) }} />
                  {x.from} → {x.to}
                </>
              ),
              value: x.mutual ? "♥ 통했어요" : `${formatCount(x.n)}번`,
            }))}
          />
        </Card>
      )}
      {f.pace.length > 0 && (
        <Card id="pace" title="사람 가리는 칼답" index={0} big={f.pace[0].name}>
          <Note>
            {f.pace[0].fast.to}에게는 평균 {paceText(f.pace[0].fast.sec)}, {f.pace[0].slow.to}에게는 {paceText(f.pace[0].slow.sec)}. {paceQuip(f.pace[0].times)}. 10분 안에 답한 것만 평균 냈어요.
          </Note>
          {f.pace.length > 1 && (
            <ul role="list" className="grid divide-y divide-ink/10">
              {f.pace.slice(1).map((x) => (
                <li key={x.name} className="py-2 text-base">
                  <span className="font-bold wrap-anywhere">{x.name}</span>
                  <span className="block text-ink-soft wrap-anywhere">
                    {x.fast.to} {paceText(x.fast.sec)}, {x.slow.to} {paceText(x.slow.sec)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
      {f.rally && (
        <Card id="rally" title="최장 티키타카" index={2} big={`${formatCount(f.rally.turns)}번 연속`}>
          <Note>
            {f.rally.a}, {f.rally.b}. {shortDay(f.rally.date)}에 {f.rally.minutes >= 1 ? `${formatCount(f.rally.minutes)}분 동안` : "순식간에"} 둘이서만 주고받았어요. {rallyQuip(f.rally.turns)}.
          </Note>
        </Card>
      )}
      {f.laughs.length > 0 && (
        <Card id="laughs" title="웃음 타율" index={3} big={f.laughs[0].name}>
          <Note>말을 꺼냈을 때 바로 다음 답에 ㅋㅋ가 있던 비율이에요. 야구처럼 .300이면 열 번에 세 번이에요.</Note>
          <ol className="grid gap-2.5">
            {f.laughs.map((x) => (
              <li key={x.name} className="grid grid-cols-1 gap-1 text-base">
                <span className="flex min-w-0 items-baseline justify-between gap-3">
                  <span className="min-w-0 wrap-anywhere">{x.name}</span>
                  <span className="shrink-0 text-ink-soft">
                    {battingAverage(x.rate)} · {formatCount(x.hits)}번
                  </span>
                </span>
                <MeterBar ratio={x.rate / f.laughs[0].rate} color={color(x.name)} />
              </li>
            ))}
          </ol>
        </Card>
      )}
      {f.phrases.length > 0 && (
        <Card id="receipt" title="말 영수증" index={4} big={`${f.phrases[0].label} ${formatCount(f.phrases[0].n)}번`}>
          <Note>정해 둔 말이 든 글을 셌어요. 오른쪽은 가장 많이 쓴 사람이에요.</Note>
          <Rows rows={f.phrases.map((p) => ({ key: p.key, label: `${p.label} ${formatCount(p.n)}번`, value: <span className="wrap-anywhere">{p.who}</span> }))} />
          {f.loves !== null && <Note>{f.loves === 0 ? "‘사랑해’는 한 번도 없었어요." : `‘사랑해’는 ${f.loves}번뿐이었어요.`}</Note>}
        </Card>
      )}
    </>
  );
}

/** AI가 쓴 사건·한마디·상(v4.5). 넘겨 보는 결산에서 줄인 인용까지 모두 적는다 */
function AiCards({ ai, color }: { ai: StoredRecap; color: (name: string) => string }) {
  const [line, ...others] = ai.lines;
  return (
    <>
      {ai.events.length > 0 && (
        <Card id="events" title={eventsTitle(ai.events.length)} index={0} big={ai.events[0].title}>
          <Note>AI가 대화를 읽고 고른 일이에요. 말풍선은 그날 실제로 오간 말이에요.</Note>
          <ol className="grid grid-cols-1 gap-5">
            {ai.events.map((e, i) => (
              <li key={e.msg_id} className="grid min-w-0 grid-cols-1 gap-2">
                <p className="text-[1.0625rem] font-bold wrap-anywhere">
                  {i + 1}. {e.title}
                </p>
                <p className="text-base wrap-anywhere">{e.story}</p>
                <ChatRoom>
                  <Evidence sender={e.sender} at={e.at} quote={e.quote} />
                </ChatRoom>
              </li>
            ))}
          </ol>
        </Card>
      )}
      {line && (
        <Card id="quote" title="올해의 한마디" index={1}>
          <ChatRoom>
            <Evidence sender={line.sender} at={line.at} quote={line.quote} />
          </ChatRoom>
          <Note>{line.why}</Note>
          {others.length > 0 && (
            <>
              <h3 className="text-[1.0625rem] font-bold">아깝게 떨어진 말</h3>
              <ChatRoom>
                {others.map((x) => (
                  <Evidence key={x.msg_id} sender={x.sender} at={x.at} quote={x.quote} />
                ))}
              </ChatRoom>
            </>
          )}
        </Card>
      )}
      {ai.awards.length > 0 && (
        <Card id="prizes" title="AI가 주는 상" index={2}>
          <ul role="list" className="grid grid-cols-1 divide-y divide-ink/10">
            {ai.awards.map((x) => (
              <li key={x.to} className="grid min-w-0 grid-cols-1 gap-2 py-4 first:pt-1 last:pb-0">
                <p className="text-[1.0625rem] font-bold wrap-anywhere">
                  {x.name}
                  <span className="ml-2 font-normal text-ink-soft">
                    <span aria-hidden className="mr-1.5 inline-block size-2.5 rounded-sm align-middle" style={{ backgroundColor: color(x.to) }} />
                    {x.to}
                  </span>
                </p>
                <p className="text-base wrap-anywhere">{x.reason}</p>
                {x.said && (
                  <ChatRoom>
                    <Evidence sender={x.said.sender} at={x.said.at} quote={x.said.quote} />
                  </ChatRoom>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function ProphecyCard({ ai, pair }: { ai: StoredRecap; pair: boolean }) {
  return (
    <Card id="prophecy" title={`${ai.year + 1}년 예언`} index={1}>
      <Note>AI가 올해 버릇을 보고 지어낸 이야기예요. 내년 이맘때 맞았는지 열어 보세요.</Note>
      <dl className="grid divide-y divide-ink/10">
        {orderProphecies(ai).map((x) => (
          <div key={x.who} className="py-2.5 text-base">
            <dt className="font-bold wrap-anywhere">{prophecyWho(x.who, pair)}</dt>
            <dd className="wrap-anywhere">{x.text}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

/** 단톡방에 올릴 한 장. 다른 카드를 안 봐도 읽히게 이름표와 값을 한 줄씩 */
function Summary({ recap: r, title, pair }: { recap: Recap; title: string; pair: boolean }) {
  const couple = r.fun.couples.at(0);
  const rows: [string, string][] = [
    ["주고받은 메시지", `${formatCount(r.total)}개`],
    ["대화한 날", `${formatCount(r.activeDays)}일`],
    ["가장 뜨거웠던 날", `${shortDay(r.busiest.date)} · ${formatCount(r.busiest.count)}개`],
    ["가장 시끄러운 달", `${r.topMonth.month}월 · ${formatCount(r.topMonth.count)}개`],
    ["최장 연속", `${formatCount(r.streak.days)}일`],
    ["올해의 수다왕", `${r.ranking[0].name} · ${formatPercent(r.ranking[0].share)}`],
    ...(couple ? ([[r.fun.whole ? "이 방 베스트 커플" : "베스트 커플", `${couple.a} ♥ ${couple.b}`]] as [string, string][]) : []),
  ];
  return (
    <Paper as="section" aria-labelledby="recap-summary" data-recap-card="summary" className="grid grid-cols-1 gap-3 px-5 py-5">
      <h2 id="recap-summary" className="text-[1.25rem] leading-tight font-bold tracking-tight">
        <Highlight color="mint">{title} 한 장 요약</Highlight>
      </h2>
      <p className="text-[1.375rem] leading-tight font-bold tracking-tight wrap-anywhere">{roomName(r.room, pair)}</p>
      <dl className="grid divide-y divide-ink/10">
        {rows.map(([k, v]) => (
          <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5">
            <dt className="shrink-0 text-base text-ink-soft">{k}</dt>
            <dd className="min-w-0 text-right text-[1.0625rem] font-bold wrap-anywhere">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="text-[0.8125rem] text-ink-soft">
        {r.year}년 {shortDay(r.from)} ~ {shortDay(r.to)} · analytalk
      </p>
    </Paper>
  );
}

/**
 * 결산 카드 줄과 저장·공유 버튼. 틀(PageFrame)과 위쪽 링크는 부르는 화면이 그린다. link: 지금 주소가 공유할 수 있는 결산 주소일 때만 true.
 * stats: 사람 색의 기준. 리포트·통계 화면과 같은 사람이 같은 색이 되게 그해 순위가 아니라 전체 통계로 정한다
 */
export function RecapView({ recap: r, stats, concept, link }: { recap: Recap; stats: Pick<ChatStats, "byPerson">; concept: RecapConcept; link: boolean }) {
  const title = recapTitle(r.year, concept);
  const color = personColor(stats);
  const king = r.ranking[0];
  const pair = concept === "couple";
  return (
    <>
      <Paper as="header" tape={tapeAt(0)} className="grid grid-cols-1 gap-3 px-5 pt-7 pb-5">
        <p className="text-[0.8125rem] text-ink-soft">{r.ai ? "숫자는 코드가 세고, 사건·한마디·상·예언은 AI가 썼어요" : "코드가 센 숫자로만 만든 결산이에요"}</p>
        <h1 id="recap-title" tabIndex={-1} className="text-[1.75rem] leading-tight font-bold tracking-tight outline-none">
          <Highlight>{title}</Highlight>
        </h1>
        <RecapReplay />
        <ul role="list" className="flex min-w-0 flex-wrap gap-x-1.5 gap-y-2">
          <li className="min-w-0">
            <Sticker>
              {r.from} ~ {r.to}
            </Sticker>
          </li>
          {r.ranking.map((x) => (
            <li key={x.name} className="min-w-0">
              <Sticker>{x.name}</Sticker>
            </li>
          ))}
        </ul>
      </Paper>

      <div className="grid gap-2">
        <PolaroidStrip className="md:mx-auto md:w-full md:max-w-[36rem]">
          <Polaroid index={0} tone="butter" caption="올해 메시지" value={formatCount(r.total)} unit="개" />
          <Polaroid index={1} tone="mint" caption="대화한 날" value={formatCount(r.activeDays)} unit="일" />
          <Polaroid index={2} tone="pink" caption="하루 평균" value={formatCount(r.perActiveDay)} unit="개" sub="대화한 날 기준" />
        </PolaroidStrip>
        <p className="px-1 text-center text-base text-ink-soft">
          <span aria-hidden>📚 </span>
          {messageQuip(r.total)}
        </p>
      </div>

      <Card id="busiest" title="가장 뜨거웠던 날" index={0} big={dayWithWeekday(r.busiest.date)}>
        <Note>이날 하루에만 {formatCount(r.busiest.count)}개. 무슨 날이었는지 기억나요?</Note>
      </Card>

      <Card id="months" title="월별 수다" index={1} big={`${r.topMonth.month}월이 가장 시끄러웠다`}>
        <div className="grid gap-1">
          <Columns
            look="scrap"
            height={96}
            label={`월별 메시지 수. 가장 많은 달은 ${r.topMonth.month}월 ${formatCount(r.topMonth.count)}개`}
            values={r.months}
            titles={r.months.map((n, i) => `${i + 1}월 · ${n === null ? "기록 없음" : `${formatCount(n)}개`}`)}
            color={PALETTE.main}
            emphasis={r.topMonth.month - 1}
          />
          <ColumnTicks labels={r.months.map((_, i) => String(i + 1))} />
        </div>
        <Note>
          {r.topMonth.month}월 한 달에 {formatCount(r.topMonth.count)}개
        </Note>
      </Card>

      <Card
        id="ranking"
        title="올해의 수다왕"
        index={2}
        big={
          <>
            <span aria-hidden>👑 </span>
            {king.name}
          </>
        }
      >
        <ol className="grid gap-2.5">
          {r.ranking.map((x) => (
            <li key={x.name} className="grid grid-cols-1 gap-1 text-base">
              <span className="flex min-w-0 items-baseline justify-between gap-3">
                <span className="min-w-0 wrap-anywhere">{x.name}</span>
                <span className="shrink-0 text-ink-soft">
                  {formatPercent(x.share)} · {formatCount(x.count)}개
                </span>
              </span>
              <MeterBar ratio={x.count / king.count} color={color(x.name)} />
            </li>
          ))}
        </ol>
      </Card>

      <Card id="kings" title="이달의 수다왕" index={3}>
        <ol className="grid divide-y divide-ink/10">
          {r.monthKings.map((k) => (
            <li key={k.month} className="flex min-w-0 items-baseline gap-3 py-2 text-base">
              <span className="w-10 shrink-0 text-ink-soft">{k.month}월</span>
              <span className="min-w-0 flex-1 font-bold wrap-anywhere">
                <span aria-hidden className="mr-1.5 inline-block size-2.5 rounded-sm align-middle" style={{ backgroundColor: color(k.name) }} />
                {k.name}
              </span>
              <span className="shrink-0 text-ink-soft">{formatCount(k.count)}개</span>
            </li>
          ))}
        </ol>
      </Card>

      {r.swing && <SwingCard value={r.swing} />}

      <Card id="streak" title="최장 연속" index={4} big={`${formatCount(r.streak.days)}일 연속`}>
        <div>
          {r.streak.days > 1 && (
            <Note>
              {shortDay(r.streak.from)}부터 {shortDay(r.streak.to)}까지 하루도 안 걸렀어요.
            </Note>
          )}
          <Note>{streakQuip(r.streak.days)}</Note>
        </div>
      </Card>

      {r.lastYear && (
        <Card
          id="lastYear"
          title="작년과 비교"
          index={5}
          big={yearChange(r.lastYear).headline}
        >
          <LastYear year={r.year} value={r.lastYear} />
        </Card>
      )}

      {r.topHour !== null && (
        <Card id="hour" title="가장 수다스러운 시간" index={6} big={hourLabel(r.topHour)}>
          <Note>올해 메시지가 가장 많이 오간 시각이에요.</Note>
        </Card>
      )}
      <FunCards recap={r} color={color} />
      <TitleCards cards={r.titles} colorOf={color} />
      <TitleCards cards={r.fun.awards} colorOf={color} id="recap-awards" heading={r.fun.whole ? "이색 시상식 · 방 전체 기간" : "이색 시상식"} />

      {r.ai && <AiCards ai={r.ai} color={color} />}
      <Card id="room" title={pair ? "우리 둘 유형" : "우리 방 유형"} index={0} big={roomName(r.room, pair)}>
        <Note>{r.room.quip}</Note>
        <Rows rows={r.room.parts.map((p) => ({ key: p.key, label: roomWord(p, pair), value: p.why }))} />
      </Card>
      {r.ai && r.ai.prophecies.length > 0 && <ProphecyCard ai={r.ai} pair={pair} />}
      <Summary recap={r} title={title} pair={pair} />
      <RecapActions cards={recapCards(r)} title={title} link={link} />
    </>
  );
}

/** 결산이 없는 통계(철이 아니거나 그해 메시지가 모자람)로 결산 주소를 연 경우 */
export function RecapEmpty() {
  return (
    <Paper as="section" tape={tapeAt(0)} className="grid gap-2 px-5 pt-7 pb-5 text-base">
      <h1 className="text-[1.375rem] leading-tight font-bold tracking-tight">아직 결산할 게 없어요</h1>
      <p>연말결산은 10월부터 이듬해 2월 사이에 내보낸 대화로, 그해 메시지가 어느 정도 쌓였을 때 만들어져요.</p>
    </Paper>
  );
}
