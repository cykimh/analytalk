// 우리 방 유형(v4.4, 2026-12-23 사용자: "추천 세 개 넣기"): 떠드는 때 · 떠드는 모양 · 답하는 빠르기를 한 낱말씩 붙여 방을 한 줄로 부른다("새벽 폭주형 칼답방").
// 낱말과 문구는 고정이고 AI는 없다. 낱말마다 그렇게 부른 까닭(why)을 숫자로 붙인다. 이름은 들어가지 않는다.
// 시간대·답장 빠르기는 그해만 센 통계가 있을 때만 알 수 있다. 없으면 평일·주말과 하루 평균으로 대신하거나 뺀다
import { formatCount, formatDuration, formatPercent } from "@/components/stats/format";

export const ROOM_RULES = {
  /** 떠드는 때: 메시지에서 차지하는 비율. 하루 24시간에 고르게 떠들면 새벽·아침은 17~21%지만 실제 방은 5% 안팎이다 */
  dawn: 0.12,
  morning: 0.15,
  evening: 0.42,
  daytime: 0.6,
  /** 주말 비율(고르면 2/7 = 29%) */
  weekend: 0.38,
  weekday: 0.12,
  /** 가장 뜨거운 날이 떠든 날 평균의 몇 배면 폭주형인지, 그날 메시지 하한 */
  burst: 6,
  burstMin: 50,
  /** 기록이 있는 날 중 떠든 날의 비율 */
  everyday: 0.9,
  steady: 0.5,
  /** 답장 간격(중앙값, 분) */
  instant: 1,
  quick: 5,
  slow: 30,
  /** 답장 간격을 모를 때: 떠든 날 하루 평균 */
  loud: 150,
  chatty: 30,
} as const;

export interface RoomPart {
  key: string;
  word: string;
  /** 둘뿐인 방에서 달리 부르는 말 */
  pairWord?: string;
  /** 그렇게 부른 까닭(숫자) */
  why: string;
}
export interface RoomType {
  /** 떠드는 때(모르면 없다) · 모양 · 빠르기 차례 */
  parts: RoomPart[];
  quip: string;
}

export interface RoomInput {
  /** 시각(0~23)마다 메시지 수. 그해만 센 통계가 없으면 null */
  hours: readonly number[] | null;
  /** 답장 간격 중앙값(ms). 모르면 null */
  replyMs: number | null;
  total: number;
  /** 토·일요일 메시지 */
  weekend: number;
  busiest: number;
  activeDays: number;
  /** 기록이 있는 날 수(첫 메시지부터 마지막 메시지까지) */
  recordedDays: number;
}

const QUIPS: Record<string, string> = {
  dawn: "잠은 내일의 내가 자기로 했다",
  weekend: "평일엔 각자 살다가 주말에 모인다",
  morning: "알람보다 먼저 울린다",
  evening: "하루는 해가 지고 나서 시작된다",
  office: "할 일은 언제 하는지 아무도 묻지 않았다",
  daytime: "해가 떠 있는 동안은 조용할 틈이 없다",
  allday: "언제 열어도 새 말이 와 있다",
  weekday: "주말엔 서로 찾지 않는다",
  burst: "한번 터지면 아무도 못 말린다",
  everyday: "하루라도 안 떠들면 허전하다",
  steady: "잊을 만하면 또 말을 꺼낸다",
  sparse: "살아 있다는 것만 확인했다",
  letter: "늦어도 답은 꼭 온다",
};

function timePart(x: RoomInput): RoomPart | null {
  const R = ROOM_RULES;
  const off = x.weekend / x.total;
  const weekend: RoomPart = { key: "weekend", word: "주말", why: `토·일요일에 온 메시지가 ${formatPercent(off)}` };
  const all = x.hours?.reduce((a, b) => a + b, 0) ?? 0;
  if (!x.hours || all === 0) {
    if (off >= R.weekend) return weekend;
    return off <= R.weekday ? { key: "weekday", word: "평일", why: `평일에 온 메시지가 ${formatPercent(1 - off)}` } : null;
  }
  const share = (from: number, to: number) => x.hours!.slice(from, to).reduce((a, b) => a + b, 0) / all;
  const at = (key: string, word: string, label: string, v: number): RoomPart => ({ key, word, why: `${label}에 온 메시지가 ${formatPercent(v)}` });
  const [dawn, morning, day, evening] = [share(0, 5), share(5, 9), share(9, 18), share(18, 24)];
  if (dawn >= R.dawn) return at("dawn", "새벽", "자정~새벽 5시", dawn);
  if (off >= R.weekend) return weekend;
  if (morning >= R.morning) return at("morning", "아침", "아침 5~9시", morning);
  if (evening >= R.evening) return at("evening", "밤", "저녁 6시~자정", evening);
  if (day >= R.daytime) {
    return off <= R.weekday
      ? at("office", "평일 낮", "아침 9시~저녁 6시", day)
      : at("daytime", "대낮", "아침 9시~저녁 6시", day);
  }
  return { key: "allday", word: "온종일", why: `낮에 온 메시지가 ${formatPercent(day)}, 저녁엔 ${formatPercent(evening)}` };
}

function rhythmPart(x: RoomInput): RoomPart {
  const R = ROOM_RULES;
  const times = x.busiest / (x.total / x.activeDays);
  const seen = x.activeDays / x.recordedDays;
  if (times >= R.burst && x.busiest >= R.burstMin) return { key: "burst", word: "폭주형", why: `가장 뜨거운 날엔 평소의 ${Math.floor(times)}배` };
  const why = `${formatCount(x.recordedDays)}일 중 ${formatCount(x.activeDays)}일 출석`;
  if (seen >= R.everyday) return { key: "everyday", word: "개근형", why };
  return seen >= R.steady ? { key: "steady", word: "꾸준형", why } : { key: "sparse", word: "생존신고형", why };
}

function pacePart(x: RoomInput): RoomPart {
  const R = ROOM_RULES;
  if (x.replyMs !== null) {
    const minutes = x.replyMs / 60_000;
    const why = `답장까지 보통 ${formatDuration(x.replyMs)}`;
    if (minutes <= R.instant) return { key: "instant", word: "칼답방", pairWord: "칼답 사이", why };
    if (minutes <= R.quick) return { key: "quick", word: "수다방", pairWord: "수다 사이", why };
    if (minutes <= R.slow) return { key: "slow", word: "느긋방", pairWord: "느긋한 사이", why };
    return { key: "letter", word: "편지방", pairWord: "펜팔 사이", why };
  }
  const per = Math.round(x.total / x.activeDays);
  const why = `떠든 날엔 하루 평균 ${formatCount(per)}개`;
  if (per >= R.loud) return { key: "loud", word: "왁자지껄방", pairWord: "왁자지껄 사이", why };
  return per >= R.chatty ? { key: "chatty", word: "수다방", pairWord: "수다 사이", why } : { key: "quiet", word: "소곤방", pairWord: "소곤소곤 사이", why };
}

export function roomType(x: RoomInput): RoomType {
  const time = timePart(x);
  const rhythm = rhythmPart(x);
  const pace = pacePart(x);
  // 답이 뜸한 방에 "새 말이 와 있다"고 하지 않는다
  return { parts: [...(time ? [time] : []), rhythm, pace], quip: QUIPS[pace.key === "letter" ? "letter" : (time ?? rhythm).key] };
}

export const roomWord = (p: RoomPart, pair: boolean) => (pair ? (p.pairWord ?? p.word) : p.word);
/** "새벽 폭주형 칼답방", 1:1이면 "새벽 폭주형 칼답 사이" */
export const roomName = (room: RoomType, pair: boolean) => room.parts.map((p) => roomWord(p, pair)).join(" ");
