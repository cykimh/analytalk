"use client";

// 넘겨 보는 연말결산(v4.1)의 장면들. 순서와 있는 장면은 lib/recap/deck의 deckScenes가 정하고, 움직임은 모두 deck.module.css가 data-on으로 켠다.
// 글자는 화면이 꺼져 있어도(SSR·화면 읽기) 그대로 있다: 굴러가는 숫자·도는 이름은 장식(aria-hidden)이고 옆에 sr-only 글을 둔다
import { type CSSProperties, Fragment, type ReactNode, useEffect, useRef } from "react";
import { formatCount, formatPercent } from "@/components/stats/format";
import { dayWithWeekday, type Recap, recapTitle, shortDay, streakQuip, yearChange } from "@/lib/recap/build";
import { eventsTitle, orderProphecies, prizePages, prophecyWho, saidDay } from "@/lib/recap/ai";
import { busiestTimes, coupleRunners, DECK_ARROWS, DECK_TITLES, deckArrows, deckRanking, perDot, type SceneKey, textUnits, titleFace, topMonthKing } from "@/lib/recap/deck";
import { arrowHeadline, battingAverage, paceQuip, paceText, rallyQuip } from "@/lib/recap/fun";
import { roomName, roomWord } from "@/lib/recap/room";
import { downLines, upLines } from "@/lib/recap/swing";
import { hourLabel, messageQuip, peakQuip } from "@/lib/stats/quips";
import type { TitleCard } from "@/lib/stats/titles";
import { paintDots } from "./confetti";
import s from "./deck.module.css";

/** 사람 색(잉크 글자가 읽히는 원색). 리포트·통계 화면의 크레파스 색과 같은 순서로 붙인다 */
const SERIES = ["#ffd84d", "#22d3a6", "#ff7a59", "#5b8cff", "#ff5fa2", "#b49bff", "#2dd4bf", "#c5f04a"] as const;
const REST = "#9aa3bd";
const YEAR_COLORS = ["#5b8cff", "#22d3a6", "#ffd84d", "#ff5fa2"] as const;
const MAX_DOTS = 3000;

export interface DeckData {
  recap: Recap;
  /** 사람 이름(전체 통계에서 메시지 많은 순). 색의 기준 */
  people: string[];
  pair: boolean;
}

/** 장면마다: 바탕, 글자색(true면 잉크), 자동 재생에서 머무는 시간(ms) */
export const LOOK: Record<SceneKey, { bg?: string; dark?: boolean; ms?: number }> = {
  cover: { bg: "#0b1020" },
  total: { bg: "#141b34" },
  days: { bg: "#7340ee", ms: 6000 },
  streak: { bg: "#22d3a6", dark: true },
  busiest: { bg: "#ffd84d", dark: true },
  months: { bg: "#ff7a59", dark: true },
  lastYear: { bg: "#c5f04a", dark: true },
  hours: { bg: "#0b1020", ms: 6000 },
  king: { bg: "#ff5fa2", dark: true, ms: 8000 },
  ranking: { bg: "#f6f4ee", dark: true, ms: 7000 },
  kings: { bg: "#5b8cff", dark: true, ms: 6500 },
  swing: { bg: "#d6efff", dark: true, ms: 7500 },
  couple: { bg: "#ff4f70", dark: true, ms: 8000 },
  arrows: { bg: "#3a1259", ms: 8500 },
  pace: { bg: "#b49bff", dark: true, ms: 9000 },
  rally: { bg: "#0b6b48", ms: 6500 },
  laughs: { bg: "#ff9f2e", dark: true, ms: 7000 },
  receipt: { bg: "#2dd4bf", dark: true, ms: 8500 },
  titles: { bg: "#7340ee", ms: 8000 },
  awards: { bg: "#ffd84d", dark: true, ms: 8000 },
  events: { bg: "#c8102e", ms: 10500 },
  quote: { bg: "#a9c8e6", dark: true, ms: 8500 },
  prizes: { bg: "#ffd84d", dark: true, ms: 9500 },
  prizes2: { bg: "#ffd84d", dark: true, ms: 9500 },
  prizes3: { bg: "#ffd84d", dark: true, ms: 9500 },
  room: { bg: "#0b1020", ms: 8000 },
  prophecy: { bg: "#1b0b3b", ms: 10500 },
  final: {},
};

const v = (vars: Record<string, string | number>) => vars as CSSProperties;
const base = (sec: number) => v({ "--base": `${sec}s` });

/** 낱말이 하나씩 올라오는 글 */
function Words({ children, at = 0.1 }: { children: string; at?: number }) {
  return (
    <span style={base(at)}>
      {children.split(" ").map((word, i) => (
        <Fragment key={i}>
          {i > 0 && " "}
          <span className={s.word}>
            <span style={v({ "--i": i })}>{word}</span>
          </span>
        </Fragment>
      ))}
    </span>
  );
}

/** 자리마다 굴러가서 멈추는 숫자 */
function Roll({ value, unit, at = 0.3 }: { value: number; unit: string; at?: number }) {
  const text = formatCount(value);
  return (
    <>
      <span className="sr-only">
        {text}
        {unit}
      </span>
      <span aria-hidden className={s.num} style={base(at)}>
        {[...text].map((ch, i) =>
          /\d/.test(ch) ? (
            <span key={i} className={s.digit}>
              <span className={s.col} style={v({ "--d": 10 + Number(ch), "--i": i })}>
                {Array.from({ length: 20 }, (_, d) => (
                  <span key={d}>{d % 10}</span>
                ))}
              </span>
            </span>
          ) : (
            <span key={i}>{ch}</span>
          ),
        )}
        <span className={s.unit}>{unit}</span>
      </span>
    </>
  );
}
/** 굴러가는 숫자 + 단위의 폭(em). 화면 폭에 맞춰 글자를 줄이는 데 쓴다 */
const rollUnits = (value: number, unit: string) => v({ "--u": (formatCount(value).length * 0.6 + unit.length * 0.42 + 0.15).toFixed(2) });

const Blob = ({ c, at, z = 1, t = 14 }: { c: string; at: CSSProperties; z?: number; t?: number }) => (
  <div aria-hidden className={s.shape} style={{ ...at, ...v({ "--z": z }) }}>
    <b className={s.blob} style={v({ "--c": c, "--t": `${t}s` })} />
  </div>
);
const Chat = ({ c, at, z = 1, t = 5, r = -4, mine = false, children }: { c: string; at: string; z?: number; t?: number; r?: number; mine?: boolean; children: string }) => (
  <div aria-hidden className={`${s.shape} ${at}`} style={v({ "--z": z })}>
    <b className={mine ? `${s.chat} ${s.mine}` : s.chat} style={v({ "--c": c, "--t": `${t}s`, "--r": `${r}deg` })}>
      {children}
    </b>
  </div>
);

function Cover({ recap: r, pair, extra }: DeckData & { extra: ReactNode }) {
  return (
    <>
      <Chat c="#5b8cff" at={s.at1} z={1.4} t={4.6} r={5} mine>ㅋㅋㅋㅋㅋ</Chat>
      <Chat c="#ff5fa2" at={s.at2} z={0.7} t={5.6} r={-7}>오늘 뭐 먹지</Chat>
      <Chat c="#ffd84d" at={s.at3} z={1.8} t={5} r={-5} mine>ㅇㅇ ㄱㄱ</Chat>
      <Chat c="#22d3a6" at={s.at4} z={1} t={6.2} r={6}>헐 대박</Chat>
      <div className={s.z}>
        <h1 id="deck-title" className={s.giant} style={v({ "--u": 2.5 })}>
          <span className="sr-only">{recapTitle(r.year, pair ? "couple" : "group")}</span>
          <span aria-hidden className={s.flip} style={base(0.2)}>
            {[...String(r.year)].map((d, i) => (
              <span key={i} style={{ color: YEAR_COLORS[i % YEAR_COLORS.length], ...v({ "--i": i }) }}>
                {d}
              </span>
            ))}
          </span>
        </h1>
        <p aria-hidden className={s.mid}>
          <Words at={0.8}>{pair ? "우리 둘 결산" : "우리 방 결산"}</Words>
        </p>
        <p className={`${s.sub} ${s.a}`} style={base(1.2)}>
          {pair ? "둘이" : `${r.ranking.length}명이`} 떠든 한 해를 돌려 봐요.
        </p>
        <div className={s.a} style={base(1.5)}>
          {extra}
        </div>
      </div>
    </>
  );
}

function Total({ recap: r, people, on, calm }: DeckData & { on: boolean; calm: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const per = perDot(r.total, MAX_DOTS);
  const rows = deckRanking(r).map((x) => ({ ...x, color: x.rest ? REST : personHex(people)(x.name) }));
  const groups = JSON.stringify(rows.map((x) => ({ color: x.color, dots: Math.max(1, Math.round(x.count / per)) })));
  useEffect(() => {
    if (on && canvas.current) return paintDots(canvas.current, JSON.parse(groups), calm);
  }, [on, calm, groups]);
  return (
    <>
      <canvas ref={canvas} aria-hidden className={s.dots} />
      <div aria-hidden className={s.scrim} />
      <div className={s.z}>
        <h2 className={s.kicker}>
          <Words>올해 주고받은 메시지</Words>
        </h2>
        <p className={s.giant} style={rollUnits(r.total, "개")}>
          <Roll value={r.total} unit="개" />
        </p>
        <p className={`${s.mid} ${s.a}`} style={base(1.8)}>
          {messageQuip(r.total)}
        </p>
        <div className={s.a} style={base(2.3)}>
          <p className={s.sub}>점 하나가 메시지 {per === 1 ? "하나" : `${formatCount(per)}개`}예요.</p>
          <ul role="list" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-base font-bold">
            {rows.map((x) => (
              <li key={x.name} className="inline-flex min-w-0 items-center gap-1.5">
                <i aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: x.color }} />
                <span className="min-w-0 wrap-anywhere">{x.name}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}

function Days({ recap: r }: DeckData) {
  const max = r.busiest.count;
  let k = 0;
  return (
    <>
      <Blob c="rgb(255 255 255 / 0.14)" at={{ width: "48vmin", height: "48vmin", right: "-14vmin", top: "-12vmin" }} />
      <div className={s.z}>
        <h2 className={s.kicker}>
          <Words>우리가 떠든 날</Words>
        </h2>
        <p className={s.giant} style={{ ...rollUnits(r.activeDays, "일"), fontSize: "min(clamp(96px, 13vw, 170px), 19vh)" }}>
          <Roll value={r.activeDays} unit="일" />
        </p>
        <p className={`${s.sub} ${s.a}`} style={base(0.9)}>
          떠든 날엔 하루 평균 {formatCount(r.perActiveDay)}개씩. 진할수록 많이 떠든 날이에요.
        </p>
        <div aria-hidden className={s.calendar}>
          {r.calendar.map((days, m) => (
            <div key={m}>
              <span>{m + 1}월</span>
              {days.map((n, d) => {
                if (!n) return <i key={d} />;
                const day = `${r.year}-${String(m + 1).padStart(2, "0")}-${String(d + 1).padStart(2, "0")}`;
                return <i key={d} data-n data-top={day === r.busiest.date || undefined} style={v({ "--o": (0.3 + 0.7 * Math.sqrt(n / max)).toFixed(2), "--k": k++ })} />;
              })}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function Busiest({ recap: r }: DeckData) {
  const times = busiestTimes(r);
  const rows = [
    { label: "평소", n: r.perActiveDay, c: "rgb(11 16 32 / 0.4)" },
    { label: "이날", n: r.busiest.count, c: "#0b1020" },
  ];
  return (
    <>
      <div aria-hidden className={s.ripple} style={{ left: "82%", top: "24%" }}>
        <i /> <i /> <i />
      </div>
      <div className={s.z}>
        <div className={s.shake}>
          <h2 className={s.kicker}>
            <Words>가장 뜨거웠던 날</Words>
          </h2>
          <p className={`${s.big} ${s.stamp}`} style={{ ...base(0.4), ...v({ "--u": 4.6 }) }}>
            {shortDay(r.busiest.date)}
          </p>
          <p className={`${s.mid} ${s.a}`} style={base(1)}>
            하루에 {formatCount(r.busiest.count)}개{times && `, 평소의 ${times}`}
          </p>
          <div className={s.vs} style={base(1.3)}>
            {rows.map((x, k) => (
              <div key={x.label}>
                <span>{x.label}</span>
                <span className={s.track}>
                  <i style={v({ "--w": `${Math.min(100, (x.n / r.busiest.count) * 100)}%`, "--c": x.c, "--k": k })} />
                </span>
                <span>{formatCount(x.n)}개</span>
              </div>
            ))}
          </div>
          <p className={`${s.sub} ${s.a}`} style={base(2)}>
            {dayWithWeekday(r.busiest.date).split(" ").at(-1)}이었어요. 무슨 날이었는지 기억나요?
          </p>
        </div>
      </div>
    </>
  );
}

function Months({ recap: r }: DeckData) {
  return (
    <>
      <Blob c="rgb(255 255 255 / 0.2)" at={{ width: "44vmin", height: "44vmin", right: "-8vmin", top: "4vmin" }} />
      <div className={s.z}>
        <h2 className={s.kicker}>
          <Words>가장 시끄러웠던 달</Words>
        </h2>
        <p className={`${s.giant} ${s.pop}`} style={{ ...base(0.35), ...v({ "--u": 2.4 }) }}>
          {r.topMonth.month}월
        </p>
        <p className={`${s.sub} ${s.a}`} style={base(0.9)}>
          한 달 동안 {formatCount(r.topMonth.count)}개, 한 해의 {formatPercent(r.topMonth.count / r.total)}가 이달에 몰렸어요.
        </p>
        <div className={s.bars} role="img" aria-label={`월별 메시지 수. ${r.months.flatMap((n, i) => (n === null ? [] : [`${i + 1}월 ${formatCount(n)}개`])).join(", ")}`}>
          {r.months.map((n, i) => (
            <div key={i} data-top={i + 1 === r.topMonth.month || undefined}>
              <i style={v({ "--h": `${((n ?? 0) / r.topMonth.count) * 88}%`, "--k": i })} />
              {i + 1}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function King({ recap: r }: DeckData) {
  const king = r.ranking[0];
  // 이름이 돌다가 수다왕에서 멈춘다. 이름이 둘뿐이면 번갈아, 많으면 앞 여덟 명
  const names = r.ranking.slice(0, 8).map((x) => x.name);
  const turns = Math.max(2, Math.ceil(14 / names.length));
  const reel = [...Array.from({ length: turns }, () => names).flat(), king.name];
  // 긴 이름은 두 줄로 접어 글자가 너무 작아지지 않게 한다
  const fit = nameFit(king.name);
  const band = Array.from({ length: 16 }, () => `수다왕 ${king.name}  ✦  `).join("");
  return (
    <>
      <div aria-hidden className={s.rays} />
      {[
        { side: { top: "calc(80px + 2.6vw)" }, r: "-3deg", from: "-100vw", back: false },
        { side: { bottom: "9%" }, r: "2.5deg", from: "100vw", back: true },
      ].map((b, i) => (
        <div key={i} aria-hidden className={`${s.band} ${s.marquee} ${b.back ? s.back : ""}`} style={{ ...b.side, ...v({ "--r": b.r, "--from": b.from, "--t": "60s" }) }}>
          <div className="whitespace-pre">{band}</div>
        </div>
      ))}
      <div className={`${s.z} ${s.center}`}>
        <span aria-hidden className={s.crown}>
          👑
        </span>
        <h2 className={s.kicker}>
          <Words>올해의 수다왕은</Words>
        </h2>
        <p className="sr-only">{king.name}</p>
        <div aria-hidden className={s.reel} style={v({ "--u": fit.units, ...(fit.lines === 2 && { "--row": "2.4em" }) })}>
          <div style={v({ "--n": reel.length - 1 })}>
            {reel.map((name, i) => (
              <span key={i}>{name}</span>
            ))}
          </div>
        </div>
        <p className={`${s.mid} ${s.a}`} style={base(3.2)}>
          {formatCount(king.count)}개
        </p>
        <p className={`${s.sub} ${s.a} mx-auto`} style={base(3.4)}>
          방에 올라온 메시지의 {formatPercent(king.share)}를 혼자 보냈어요.
        </p>
      </div>
    </>
  );
}

function Ranking({ recap: r, people, pair }: DeckData) {
  const color = personHex(people);
  const rows = deckRanking(r);
  if (pair) {
    return (
      <div className={s.z}>
        <h2 className={s.mid}>
          <Words>누가 더 떠들었나</Words>
        </h2>
        <div className={s.split}>
          {rows.map((x) => (
            <div key={x.name} style={v({ "--w": `${Math.min(76, Math.max(24, x.share * 100))}%`, "--c": color(x.name) })}>
              <b>{x.name}</b>
              <span>{formatPercent(x.share)}</span>
            </div>
          ))}
        </div>
        <p className={`${s.sub} ${s.a}`} style={base(1.8)}>
          {rows.map((x) => `${x.name} ${formatCount(x.count)}개`).join(", ")}
        </p>
      </div>
    );
  }
  return (
    <div className={s.z}>
      <h2 className={s.mid}>
        <Words>수다 순위</Words>
      </h2>
      <ol className={s.race}>
        {rows.map((x, k) => (
          // 꼴찌부터 나와서 1등이 마지막에 들어온다
          <li key={x.name} style={v({ "--k": rows.length - 1 - k })}>
            <span className={s.raceName}>
              {!x.rest && <span aria-hidden>{k + 1}</span>}
              <b>{x.name}</b>
              <small>
                {formatPercent(x.share)} · {formatCount(x.count)}개
              </small>
            </span>
            {!x.rest && (
              <span className={s.track}>
                <i style={v({ "--w": `${(x.count / rows[0].count) * 100}%`, "--c": color(x.name) })} />
              </span>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

function Kings({ recap: r, people }: DeckData) {
  const color = personHex(people);
  const top = topMonthKing(r);
  return (
    <>
      <Blob c="rgb(255 255 255 / 0.2)" at={{ width: "40vmin", height: "40vmin", right: "-10vmin", top: "-8vmin" }} />
      <div className={s.z}>
        <h2 className={s.kicker}>
          <Words>이달의 수다왕을 가장 많이 한 사람</Words>
        </h2>
        <p className={`${s.big} ${s.pop}`} style={{ ...base(0.35), ...v({ "--u": nameFit(top.name).units }), overflowWrap: "anywhere", fontSize: "min(clamp(40px, 8vw, 110px), 14vh, calc(84vw / var(--u)))" }}>
          {top.name}
        </p>
        <p className={`${s.sub} ${s.a}`} style={base(0.7)}>
          {r.monthKings.length}달 중 {top.months}달 1등{top.all && ", 전부 가져갔어요"}
        </p>
        <ol className={`${s.cards} ${s.kings} ${r.monthKings.length > 8 ? s.dense : ""}`} style={v({ "--cols": r.monthKings.length > 6 ? 4 : 3, "--cols-m": r.monthKings.length > 8 ? 3 : 2 })}>
          {r.monthKings.map((k, i) => (
            <li key={k.month} style={v({ "--k": i, "--c": color(k.name) })}>
              <small>
                {k.month}월<span className={s.count}> · {formatCount(k.count)}개</span>
              </small>
              <b>{k.name}</b>
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}

/** 떡상·잠수(제목은 이름이 가라앉으며 지나간 다음에 나온다): 물 위로 솟는 이름과 가라앉는 이름. 한 사람뿐이면 물 높이를 옮겨 그 쪽만 보인다 */
function SwingScene({ recap: r }: DeckData) {
  const { up, down } = r.swing!;
  const half = (title: string, name: string, [fact, detail]: [string, string], move: string, at: number, titleAt = at) => (
    <div>
      <h2 className={s.kicker}>
        <Words at={titleAt}>{title}</Words>
      </h2>
      <p className={`${s.big} ${move}`} style={{ ...base(at + 0.2), ...v({ "--u": nameFit(name).units }), overflowWrap: "anywhere", fontSize: "min(clamp(62px, 8vw, 110px), 13vh, calc(84vw / var(--u)))" }}>
        {name}
      </p>
      <p className={`${s.fact} ${s.a}`} style={base(at + 1)}>
        {fact}
      </p>
      <p className={`${s.sub} ${s.a}`} style={base(at + 1.2)}>
        {detail}
      </p>
    </div>
  );
  return (
    <div className={s.sea} data-only={!down ? "up" : !up ? "down" : undefined}>
      <div aria-hidden className={s.water}>
        <svg viewBox="0 0 1200 40" preserveAspectRatio="none">
          <path d="M0 20 Q75 0 150 20 T300 20 T450 20 T600 20 T750 20 T900 20 T1050 20 T1200 20 V41 H0Z" />
        </svg>
        <div className={s.bubbles}>
          {Array.from({ length: 12 }, (_, i) => (
            <i key={i} style={v({ "--x": `${(i * 41 + 9) % 100}%`, "--t": `${5 + ((i * 5) % 6)}s`, "--at": `${-((i * 7) % 11)}s`, "--fs": `${8 + ((i * 13) % 26)}px` })} />
          ))}
        </div>
      </div>
      <div className={`${s.z} ${s.halves}`}>
        {up && half("하반기 떡상", up.name, upLines(up), s.launch, 0.2)}
        {down && half("하반기 잠수", down.name, downLines(down), s.sink, up ? 1.5 : 0.2, up ? 2.6 : 1.3)}
      </div>
    </div>
  );
}

function Streak({ recap: r }: DeckData) {
  const n = r.streak.days;
  const start = Date.parse(`${r.streak.from}T00:00:00Z`);
  // 짧으면 날짜가 적힌 도장, 길면 작은 도장으로 모두 찍는다(줄이지 않는다)
  const grid =
    n <= 40
      ? { cols: 10, gap: 6, h: "clamp(30px, 6vh, 52px)", dates: true }
      : n <= 140
        ? { cols: 20, gap: 4, h: "clamp(12px, 3.6vh, 34px)", dates: false }
        : { cols: 31, gap: 3, h: "clamp(8px, 2.4vh, 22px)", dates: false };
  return (
    <>
      <Blob c="rgb(255 255 255 / 0.26)" at={{ width: "42vmin", height: "42vmin", right: "-6vmin", top: "3vmin" }} />
      <div className={s.z}>
        <h2 className={s.kicker}>
          <Words>하루도 안 거르고</Words>
        </h2>
        <p className={s.giant} style={rollUnits(n, "일 연속")}>
          <Roll value={n} unit="일 연속" />
        </p>
        <p className={`${s.sub} ${s.a}`} style={base(0.9)}>
          {shortDay(r.streak.from)}부터 {shortDay(r.streak.to)}까지. {streakQuip(n)}.
        </p>
        <div aria-hidden className={s.stamps} style={v({ "--cols": grid.cols, "--gap": `${grid.gap}px`, "--h": grid.h, "--step": `${Math.min(60, 2400 / n).toFixed(1)}ms` })}>
          {Array.from({ length: n }, (_, k) => (
            <i key={k} style={v({ "--k": k })}>
              {grid.dates && new Date(start + k * 86_400_000).getUTCDate()}
            </i>
          ))}
        </div>
      </div>
    </>
  );
}

function LastYear({ recap: r }: DeckData) {
  const l = r.lastYear!;
  const change = yearChange(l);
  const top = Math.max(l.before, l.now);
  const row = Array.from({ length: 10 }, () => (change.pct >= 0 ? "ㅋㅋㅋㅋ ㅎㅎㅎ ㄱㄱ " : "ㅇㅇ ... ㅎ ")).join("");
  return (
    <>
      <div aria-hidden className={s.outline}>
        {["38s", "46s", "42s", "50s"].map((t, i) => (
          <div key={t} className={`${s.marquee} ${i % 2 ? s.back : ""}`} style={v({ "--t": t })}>
            <div className="whitespace-pre">{row}</div>
          </div>
        ))}
      </div>
      <div className={s.z}>
        <h2 className={s.kicker}>
          <Words>작년과 비교하면</Words>
        </h2>
        <p className={`${s.big} ${s.stamp}`} style={{ ...base(0.4), ...v({ "--u": textUnits(change.headline).toFixed(2) }) }}>
          {change.headline}
        </p>
        <p className={`${s.sub} ${s.a}`} style={base(0.8)}>
          {l.until === "12-31" ? "두 해 모두 한 해 전체를 센 수예요." : `두 해 모두 ${shortDay(`${r.year}-${l.until}`)}까지 센 수예요.`}
        </p>
        <div className={s.years}>
          {[
            [r.year - 1, l.before],
            [r.year, l.now],
          ].map(([year, n], k) => (
            <div key={year}>
              {formatCount(n)}개
              <i style={v({ "--h": `${(n / top) * 80}%`, "--k": k })} />
              {year}년
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function Hours({ recap: r }: DeckData) {
  const hours = r.hours!;
  const top = r.topHour!;
  const max = hours[top];
  return (
    <>
      <div aria-hidden className={s.spot} />
      <div className={`${s.z} ${s.two}`}>
        <div>
          <h2 className={s.kicker}>
            <Words>가장 수다스러운 시간</Words>
          </h2>
          <p className={`${s.big} ${s.pop}`} style={{ ...base(0.4), ...v({ "--u": 4.6 }), color: "#ffd84d" }}>
            {hourLabel(top)}
          </p>
          <p className={`${s.sub} ${s.a}`} style={base(0.9)}>
            {peakQuip(top)}. 이 시간에만 {formatCount(max)}개가 오갔어요.
          </p>
        </div>
        <svg viewBox="-102 -102 204 204" className={s.clock} role="img" aria-label={`시각별 메시지 수. 가장 많은 시각은 ${hourLabel(top)} ${formatCount(max)}개`}>
          <g className={s.ringSpin}>
            <circle r="34" fill="none" stroke="rgb(255 255 255 / 0.2)" strokeWidth="1.5" />
            {hours.map((n, h) => (
              <line
                key={h}
                y1="-42"
                y2="-98"
                transform={`rotate(${h * 15})`}
                style={v({ "--len": Math.max(1, (n / max) * 56).toFixed(1), "--k": h, "--c": h === top ? "#ff5fa2" : `rgb(255 216 77 / ${(0.35 + 0.65 * (n / max)).toFixed(2)})` })}
              />
            ))}
            {[0, 6, 12, 18].map((h) => (
              <text key={h} x={Math.sin((h * Math.PI) / 12) * 23} y={-Math.cos((h * Math.PI) / 12) * 23}>
                {h}시
              </text>
            ))}
          </g>
        </svg>
      </div>
    </>
  );
}

/** 그해만 센 값이 없어 전체 기간으로 셌을 때 밝힌다(v4.2 전에 만든 대화) */
const Whole = ({ recap: r }: Pick<DeckData, "recap">) => r.fun.whole && <p className={s.tag}>올해만이 아니라 방 전체 기간으로 셌어요</p>;

function Couple({ recap: r, people }: DeckData) {
  const color = personHex(people);
  const [top] = r.fun.couples;
  return (
    <>
      <div aria-hidden className={s.hearts}>
        {Array.from({ length: 11 }, (_, i) => (
          <i key={i} style={v({ "--x": `${(i * 37 + 6) % 100}%`, "--t": `${6 + ((i * 5) % 6)}s`, "--at": `${-((i * 7) % 11)}s`, "--fs": `${20 + ((i * 13) % 44)}px` })}>
            ♥
          </i>
        ))}
      </div>
      <div className={s.z}>
        <Whole recap={r} />
        <h2 className={s.kicker}>
          <Words>{r.fun.whole ? "이 방의 베스트 커플" : "올해의 베스트 커플"}</Words>
        </h2>
        <p className={s.duo} style={v({ "--u": Math.max(Number(nameFit(top.a).units), Number(nameFit(top.b).units)) })}>
          <span className="sr-only">
            {top.a}, {top.b}
          </span>
          <b aria-hidden style={v({ "--c": color(top.a) })}>
            {top.a}
          </b>
          <span aria-hidden>
            <b style={v({ "--c": color(top.b) })}>{top.b}</b>
            <i className={s.heart}>
              <i>♥</i>
            </i>
          </span>
        </p>
        <p className={s.mid} style={{ lineHeight: 1 }}>
          <span className={s.a} style={{ ...base(1.2), display: "inline-block", verticalAlign: "bottom" }}>
            서로 답장&nbsp;
          </span>
          <Roll value={top.n} unit="번" at={1.2} />
        </p>
        {top.days !== undefined && top.hour !== undefined && (
          <p className={`${s.sub} ${s.a}`} style={base(1.7)}>
            {formatCount(top.days)}일 동안 주고받았고, 둘의 단골 시간은 {hourLabel(top.hour)}예요.
          </p>
        )}
        <ul role="list" className={`${s.cards} ${s.runners}`} style={v({ "--cols": 3, "--cols-m": 1 })}>
          {coupleRunners(r.fun).map((p, k) => (
            <li key={p.key} style={v({ "--k": k + 10 })}>
              <small>
                <span aria-hidden>{p.emoji} </span>
                {p.label}
              </small>
              <b>
                <span>{p.a}</span> ♥ <span>{p.b}</span>
              </b>
              <small>{p.value}</small>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

function Arrows({ recap: r, people }: DeckData) {
  const color = personHex(people);
  const names = r.ranking.slice(0, DECK_ARROWS).map((x) => x.name);
  const arrows = deckArrows(r);
  const y = (name: string) => ((names.indexOf(name) + 0.5) / names.length) * 100;
  const votes = (name: string) => arrows.filter((x) => x.to === name).length;
  // 서로 통한 작대기는 마지막에 그려 위에 온다
  const lines = [...arrows].sort((p, q) => Number(p.mutual) - Number(q.mutual));
  return (
    <div className={s.z}>
      <Whole recap={r} />
      <h2 className={s.kicker}>
        <Words>사랑의 작대기</Words>
      </h2>
      <p className={`${s.mid} ${s.pop}`} style={base(2.6)}>
        {arrowHeadline(arrows)}
      </p>
      <ul className="sr-only">
        {arrows.map((x) => (
          <li key={x.from}>
            {x.from}의 작대기는 {x.to}
            {x.mutual && ", 서로 통했어요"}
          </li>
        ))}
      </ul>
      <div aria-hidden className={s.sticks} style={v({ "--n": names.length })}>
        <div>
          {names.map((name) => (
            <span key={name} style={v({ "--c": color(name) })}>
              {name}
            </span>
          ))}
        </div>
        <div className={s.lines}>
          {lines.map((x, k) => (
            <svg key={x.from} viewBox="0 0 100 100" preserveAspectRatio="none" data-mutual={x.mutual || undefined} style={v({ "--k": k })}>
              <line x1="0" y1={y(x.from)} x2="100" y2={y(x.to)} vectorEffect="non-scaling-stroke" />
            </svg>
          ))}
        </div>
        <div>
          {names.map((name) => (
            <span key={name} style={v({ "--c": color(name) })}>
              {votes(name) > 0 && <em>{"♥".repeat(votes(name))}</em>}
              {name}
            </span>
          ))}
        </div>
      </div>
      <p className={`${s.sub} ${s.a}`} style={base(1)}>
        유독 자주 답장한 사람을 가리켜요. 말 많은 사람에게 답이 몰리는 건 빼고 셌어요.
      </p>
    </div>
  );
}

/** 사람 가리는 칼답: 두 사람의 말풍선에 답장이 하나는 바로, 하나는 한참 '…' 뒤에 뜬다 */
function Pace({ recap: r, people }: DeckData) {
  const color = personHex(people);
  const [top, ...others] = r.fun.pace;
  return (
    <div className={s.z}>
      <h2 className={s.kicker}>
        <Words>사람 가리는 칼답왕</Words>
      </h2>
      <p className={`${s.big} ${s.pop}`} style={{ ...base(0.35), ...v({ "--u": nameFit(top.name).units }), overflowWrap: "anywhere", fontSize: "min(clamp(62px, 8vw, 110px), 13vh, calc(84vw / var(--u)))" }}>
        {top.name}
      </p>
      <p className={`${s.sub} ${s.a}`} style={base(0.8)}>
        {paceQuip(top.times)}.
      </p>
      <ul role="list" className={s.threads}>
        {[top.fast, top.slow].map((x, k) => (
          <li key={x.to} style={base(k === 0 ? 1.5 : 3.6)}>
            <b style={v({ "--c": color(x.to) })}>{x.to}</b>
            <span>
              <span className="sr-only">에게는 </span>
              <i aria-hidden>
                <i /> <i /> <i />
              </i>
              <em>{paceText(x.sec)}</em>
            </span>
          </li>
        ))}
      </ul>
      {others.length > 0 && (
        <ul role="list" className={`${s.cards} ${s.paces}`} style={v({ "--cols": 3, "--cols-m": 1 })}>
          {others.slice(0, 3).map((x, k) => (
            <li key={x.name} style={v({ "--k": k + 28 })}>
              <b>{x.name}</b>
              <small>
                {x.fast.to} {paceText(x.fast.sec)}, {x.slow.to} {paceText(x.slow.sec)}
              </small>
            </li>
          ))}
        </ul>
      )}
      <p className={`${s.sub} ${s.a}`} style={{ ...base(4.2), marginTop: "2.4vh" }}>
        10분 안에 답한 것만 평균 냈어요.
      </p>
    </div>
  );
}

function RallyScene({ recap: r, people, pair }: DeckData) {
  const color = personHex(people);
  const y = r.fun.rally!;
  const long = y.minutes >= 1 ? `${formatCount(y.minutes)}분 동안` : "순식간에";
  return (
    <div className={s.z}>
      <h2 className={s.kicker}>
        <Words>최장 티키타카</Words>
      </h2>
      <p className={s.giant} style={{ ...rollUnits(y.turns, "번"), color: "#ffd84d" }}>
        <Roll value={y.turns} unit="번" />
      </p>
      <p className={`${s.sub} ${s.a}`} style={base(0.9)}>
        {shortDay(y.date)}, {long} {pair ? "쉬지 않고 주고받았어요." : "아무도 끼어들지 못했어요."} {rallyQuip(y.turns)}.
      </p>
      <p className="sr-only">
        {y.a}, {y.b}
      </p>
      <div aria-hidden className={s.table}>
        <b style={v({ "--c": color(y.a) })}>{y.a}</b>
        <b style={v({ "--c": color(y.b) })}>{y.b}</b>
        <span className={s.ball}>
          <i />
        </span>
      </div>
    </div>
  );
}

function Laughs({ recap: r, people }: DeckData) {
  const color = personHex(people);
  const rows = r.fun.laughs.slice(0, 4);
  const [top] = rows;
  return (
    <>
      <div aria-hidden className={s.rain}>
        {Array.from({ length: 14 }, (_, i) => (
          <i key={i} style={v({ "--x": `${(i * 29 + 3) % 98}%`, "--t": `${5 + ((i * 3) % 5)}s`, "--at": `${-((i * 5) % 9)}s`, "--fs": `${22 + ((i * 17) % 40)}px` })}>
            {"ㅋ".repeat(1 + (i % 4))}
          </i>
        ))}
      </div>
      <div className={s.z}>
        <h2 className={s.kicker}>
          <Words>올해의 웃음 타율왕</Words>
        </h2>
        <p className={`${s.big} ${s.pop}`} style={{ ...base(0.35), ...v({ "--u": nameFit(top.name).units }), overflowWrap: "anywhere", fontSize: "min(clamp(40px, 8vw, 110px), 14vh, calc(84vw / var(--u)))" }}>
          {top.name}
        </p>
        <p className={`${s.sub} ${s.a}`} style={base(0.8)}>
          말 100번에 {Math.round(top.rate * 100)}번은 바로 ㅋㅋ가 돌아왔어요.
        </p>
        <ol className={s.race}>
          {rows.map((x, k) => (
            <li key={x.name} style={v({ "--k": rows.length - 1 - k })}>
              <span className={s.raceName}>
                <span aria-hidden>{k + 1}</span>
                <b>{x.name}</b>
                <small>
                  타율 {battingAverage(x.rate)}
                </small>
              </span>
              <span className={s.track}>
                <i style={v({ "--w": `${(x.rate / top.rate) * 100}%`, "--c": k === 0 ? "#0b1020" : color(x.name) })} />
              </span>
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}

function Receipt({ recap: r, pair }: DeckData) {
  const f = r.fun;
  const sum = f.phrases.reduce((n, p) => n + p.n, 0);
  return (
    <>
      <Blob c="rgb(255 255 255 / 0.24)" at={{ width: "46vmin", height: "46vmin", left: "-12vmin", top: "-10vmin" }} />
      <div className={`${s.z} ${s.center}`}>
        <div className={s.receipt}>
          <h2>말 영수증</h2>
          <p>
            {r.year} {pair ? "우리 둘" : "우리 방"} · 글마다 한 번씩만 셌어요
          </p>
          <table>
            <thead>
              <tr>
                <th scope="col">품목</th>
                <th scope="col">단골</th>
                <th scope="col">수량</th>
              </tr>
            </thead>
            <tbody>
              {f.phrases.map((p, k) => (
                <tr key={p.key} style={v({ "--k": k })}>
                  <th scope="row">{p.label}</th>
                  <td>{p.who}</td>
                  <td>{formatCount(p.n)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={2}>
                  합계
                </th>
                <td>{formatCount(sum)}</td>
              </tr>
            </tfoot>
          </table>
          {f.loves !== null && (
            <p className={s.love}>
              {f.loves === 0 ? "‘사랑해’는 올해 품절이었어요" : `‘사랑해’는 올해 ${f.loves}번뿐이었어요`}
            </p>
          )}
          <div aria-hidden className={s.barcode} />
        </div>
      </div>
    </>
  );
}

/** 칭호 카드 여섯 장까지 */
function TitleGrid({ cards, className = "" }: { cards: TitleCard[]; className?: string }) {
  return (
    <ul role="list" className={`${s.cards} ${className}`} style={v({ "--cols": 3, "--cols-m": 2 })}>
      {cards.slice(0, DECK_TITLES).map((t, k) => {
        const [name, detail] = titleFace(t);
        return (
          <li key={t.key} style={v({ "--k": k })}>
            <small>
              <span aria-hidden>{t.emoji} </span>
              {t.title}
            </small>
            <b>{name}</b>
            <small>{detail}</small>
          </li>
        );
      })}
    </ul>
  );
}

function Titles({ recap: r }: DeckData) {
  return (
    <>
      <Blob c="rgb(255 95 162 / 0.55)" at={{ width: "40vmin", height: "40vmin", left: "-14vmin", bottom: "-10vmin" }} />
      <div className={s.z}>
        <h2 className={s.mid}>
          <Words>올해의 칭호</Words>
        </h2>
        <TitleGrid cards={r.titles} />
      </div>
    </>
  );
}

function Awards({ recap: r }: DeckData) {
  return (
    <>
      <div aria-hidden className={s.rays} />
      <div className={s.z}>
        <Whole recap={r} />
        <h2 className={s.mid}>
          <span aria-hidden>🏆 </span>
          <Words>이색 시상식</Words>
        </h2>
        <TitleGrid cards={r.fun.awards} className={s.gold} />
      </div>
    </>
  );
}

/** AI가 고른 올해의 사건(v4.5): 뉴스 속보. 작은 소식이 뒤에서부터 뜨고 마지막에 1위가 도장처럼 찍힌다 */
function Events({ recap: r }: DeckData) {
  const { events } = r.ai!;
  const [top, ...rest] = events;
  const at = 0.7 + rest.length * 0.4;
  const ticker = Array.from({ length: 4 }, () => events.map((e) => `${e.title}  ●  `).join("")).join("");
  return (
    <>
      <div aria-hidden className={`${s.ticker} ${s.marquee}`} style={v({ "--t": "36s" })}>
        <div className="whitespace-pre">{ticker}</div>
      </div>
      <div className={`${s.z} ${s.newsroom}`}>
        <h2 className={s.breaking}>
          <b aria-hidden>속보</b>
          <span>
            <Words>{`AI가 고른 ${eventsTitle(events.length)}`}</Words>
          </span>
        </h2>
        <div className={s.headline}>
          <p className={`${s.mid} ${s.stamp}`} style={base(at)}>
            {top.title}
          </p>
          <p className={`${s.sub} ${s.a}`} style={base(at + 0.5)}>
            {top.story}
          </p>
          <p className={`${s.said} ${s.a}`} style={base(at + 0.9)}>
            <q>{top.quote}</q>
            <small>
              {top.sender}, {saidDay(top.at)}
            </small>
          </p>
        </div>
        {rest.length > 0 && (
          <ol start={2} className={s.news}>
            {rest.map((e, k) => (
              <li key={e.msg_id} style={v({ "--k": rest.length - 1 - k })}>
                <b aria-hidden>{k + 2}</b>
                <span>{e.title}</span>
                <small>{saidDay(e.at)}</small>
              </li>
            ))}
          </ol>
        )}
      </div>
    </>
  );
}

/** 큰 말풍선의 글자 크기: 긴 말일수록 한 줄에 더 담는다. --u는 한 줄 폭(em), --l은 줄 수(어림, 낱말 단위로 접히는 몫 하나 더) */
function quoteFit(text: string): Record<"--u" | "--l", string> {
  const units = textUnits(text);
  const [, perLine] = [[5, 5], [12, 6], [24, 7], [40, 9], [60, 11]].find(([max]) => units <= max) ?? [0, 13];
  return { "--u": (Math.min(units, perLine) + 2.6).toFixed(2), "--l": String(Math.ceil(units / perLine) + (units > perLine ? 1 : 0)) };
}

/** 올해의 한마디: 대화창에 후보가 먼저 올라오고, 점 셋 뒤에 뽑힌 말이 크게 뜬다 */
function Quote({ recap: r, people }: DeckData) {
  const color = personHex(people);
  const [top, ...others] = r.ai!.lines;
  const at = 0.7 + others.length * 0.5;
  return (
    <div className={s.z}>
      <h2 className={s.kicker}>
        <Words>AI가 뽑은 올해의 한마디</Words>
      </h2>
      <div className={s.room}>
        {[...others].reverse().map((x, k) => (
          <figure key={x.msg_id} className={s.minor} style={v({ "--k": k })}>
            <figcaption>{x.sender}, 후보</figcaption>
            <blockquote>{x.quote}</blockquote>
          </figure>
        ))}
        <figure className={s.major} style={{ ...base(at + 1.4), ...v({ "--c": color(top.sender) }) }}>
          <figcaption>
            <b>{top.sender}</b>, {saidDay(top.at)}
          </figcaption>
          <div>
            <span aria-hidden className={s.typing}>
              <i /> <i /> <i />
            </span>
            <blockquote style={v(quoteFit(top.quote))}>{top.quote}</blockquote>
            <span aria-hidden className={s.pick}>
              올해의
              <br />
              한마디
            </span>
          </div>
        </figure>
      </div>
      <p className={`${s.fact} ${s.a}`} style={base(at + 2.4)}>
        {top.why}
      </p>
    </div>
  );
}

/** AI가 주는 상: 상장이 한 장씩 놓이고 붉은 도장이 찍힌다. 넷이 넘으면 장면을 나눈다(lib/recap/ai의 prizePages) */
function Prizes({ recap: r, people, page }: DeckData & { page: number }) {
  const color = personHex(people);
  const awards = prizePages(r.ai!.awards)[page];
  return (
    <>
      <div aria-hidden className={s.rays} />
      <div className={s.z}>
        <h2 className={s.mid}>
          <Words>{page === 0 ? "AI가 주는 상" : "상은 아직 남았다"}</Words>
        </h2>
        <ul role="list" className={s.diplomas} data-n={awards.length}>
          {awards.map((x, k) => (
            <li key={x.to} style={v({ "--k": k })}>
              <b>{x.name}</b>
              <span style={v({ "--c": color(x.to) })}>{x.to}</span>
              <p>{x.reason}</p>
              <i aria-hidden>
                AI
                <br />
                시상
              </i>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

/** 내년 예언: 수정 구슬 속 안개가 걷히며 방 전체의 예언이 보이고, 사람마다의 예언이 뒤따라 맑아진다 */
function Prophecy({ recap: r, people, pair }: DeckData) {
  const color = personHex(people);
  const [first, ...rest] = orderProphecies(r.ai!);
  return (
    <div className={`${s.z} ${s.seance}`}>
      <div>
        <h2 className={s.kicker}>
          <Words>{`AI가 내다본 ${r.year + 1}년`}</Words>
        </h2>
        <div className={s.crystal}>
          <span aria-hidden className={s.mist}>
            <i /> <i /> <i />
          </span>
          <p className={s.vision} style={base(1)}>
            <b>{prophecyWho(first.who, pair)}</b>
            {first.text}
          </p>
        </div>
      </div>
      {rest.length > 0 && (
        <ul role="list" className={s.fortunes}>
          {rest.map((x, k) => (
            <li key={x.who} className={s.vision} style={{ ...base(2.4 + k * 0.7), ...v({ "--c": color(x.who) }) }}>
              <b>{prophecyWho(x.who, pair)}</b>
              {x.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** 우리 방 유형: 낱말이 하나씩 딱지로 붙고, 딱지마다 그렇게 부른 까닭이 적혀 있다 */
function Room({ recap: r, pair }: DeckData) {
  return (
    <div className={s.z}>
      <h2 className={s.kicker}>
        <Words>{pair ? "숫자로 본 우리 둘은" : "숫자로 본 우리 방은"}</Words>
      </h2>
      <ul role="list" className={s.labels}>
        {r.room.parts.map((p, k) => {
          const word = roomWord(p, pair);
          return (
            <li key={p.key} style={v({ "--k": k, "--u": textUnits(word).toFixed(2) })}>
              <b>{word}</b>
              <span>{p.why}</span>
            </li>
          );
        })}
      </ul>
      <p className={`${s.mid} ${s.a}`} style={base(2.6)}>
        {r.room.quip}
      </p>
    </div>
  );
}

/** 마지막 장면과 저장할 그림(RecapPoster)이 같이 쓰는 값 */
export function facts(r: Recap): [label: string, value: string][] {
  const couple = r.fun.couples.at(0);
  return [
    ["주고받은 메시지", `${formatCount(r.total)}개`],
    ["떠든 날", `${formatCount(r.activeDays)}일`],
    ["최장 연속", `${formatCount(r.streak.days)}일`],
    ["뜨거웠던 날", shortDay(r.busiest.date)],
    couple ? [r.fun.whole ? "이 방 베스트 커플" : "베스트 커플", `${couple.a} ♥ ${couple.b}`] : ["시끄러운 달", `${r.topMonth.month}월`],
    ["올해의 수다왕", r.ranking[0].name],
  ];
}

function Final({ recap: r, pair, extra }: DeckData & { extra: ReactNode }) {
  return (
    <div className={s.z}>
      <div className={s.a} style={base(0.1)}>
        <div className={s.ticket}>
          <h2 className={s.mid}>{recapTitle(r.year, pair ? "couple" : "group")}</h2>
          <div className="flex flex-wrap items-baseline gap-x-3">
            <p className={s.fact}>{roomName(r.room, pair)}</p>
            <p className="text-base font-bold text-[#4d5470]">
              {shortDay(r.from)} ~ {shortDay(r.to)}
            </p>
          </div>
          <dl>
            {facts(r).map(([k, value], i) => (
              <div key={k} style={v({ "--k": i })}>
                <dt>{k}</dt>
                <dd data-long={textUnits(value) > 9 || undefined}>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      {extra}
    </div>
  );
}

/** 이름을 화면 폭에 맞춰 키우는 값: 8자쯤까지는 한 줄, 더 길면 두 줄로 접은 폭 */
function nameFit(name: string): { lines: 1 | 2; units: string } {
  const units = textUnits(name) * 1.04;
  return units <= 8.4 ? { lines: 1, units: Math.max(2.4, units).toFixed(2) } : { lines: 2, units: (units / 2 + 1.2).toFixed(2) };
}

/** 이름 → 색. 아홉째부터는 회색 */
export const personHex = (people: string[]) => (name: string): string => SERIES[people.indexOf(name)] ?? REST;

/** 장면 하나의 속. cover·final의 단추는 부르는 쪽(RecapDeck)이 extra로 준다 */
export function SceneBody({ scene, on, calm, extra, ...data }: DeckData & { scene: SceneKey; on: boolean; calm: boolean; extra?: ReactNode }) {
  switch (scene) {
    case "cover": return <Cover {...data} extra={extra} />;
    case "total": return <Total {...data} on={on} calm={calm} />;
    case "days": return <Days {...data} />;
    case "busiest": return <Busiest {...data} />;
    case "months": return <Months {...data} />;
    case "king": return <King {...data} />;
    case "ranking": return <Ranking {...data} />;
    case "kings": return <Kings {...data} />;
    case "swing": return <SwingScene {...data} />;
    case "streak": return <Streak {...data} />;
    case "lastYear": return <LastYear {...data} />;
    case "hours": return <Hours {...data} />;
    case "couple": return <Couple {...data} />;
    case "arrows": return <Arrows {...data} />;
    case "pace": return <Pace {...data} />;
    case "rally": return <RallyScene {...data} />;
    case "laughs": return <Laughs {...data} />;
    case "receipt": return <Receipt {...data} />;
    case "titles": return <Titles {...data} />;
    case "awards": return <Awards {...data} />;
    case "events": return <Events {...data} />;
    case "quote": return <Quote {...data} />;
    case "prizes": return <Prizes {...data} page={0} />;
    case "prizes2": return <Prizes {...data} page={1} />;
    case "prizes3": return <Prizes {...data} page={2} />;
    case "prophecy": return <Prophecy {...data} />;
    case "room": return <Room {...data} />;
    case "final": return <Final {...data} extra={extra} />;
  }
}
