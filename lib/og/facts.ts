// 공유 미리보기 카드(OG)에 들어가는 것. 카톡 서버로 나가므로 이름은 하나도 넣지 않는다(v3.3 R4):
// 연재 제목·말투 이름·코드가 센 숫자·케미 온도(0~100 정수)뿐이다. 헤드라인·dek·섹션 글은 이름이 들어 있을 수 있어 쓰지 않는다
import { periodOf } from "@/components/stats/format";
import { SERIES_TITLE } from "@/components/episode/model";
import type { Tone } from "@/lib/llm/concepts";
import { toneLabel } from "@/lib/llm/toneLabel";
import type { StoredReport } from "@/lib/llm/schema";
import { type Recap, recapTitle } from "@/lib/recap/build";
import type { ChatStats } from "@/lib/stats/compute";

export interface OgSource {
  concept: "group" | "couple";
  tone: Tone;
  stats: Pick<ChatStats, "total" | "dailyCounts" | "busiestDay">;
  report: Pick<StoredReport, "chemistry"> | null;
}

export interface OgFacts {
  /** 연재 제목 · 말투 이름 */
  title: string;
  /** "메시지 121,463개 · 함께한 날 909일 · 케미 온도 92°" */
  description: string;
  series: string;
  tone: string;
  total: number;
  days: number | null;
  busiest: number | null;
  chemistry: number | null;
}

const ko = (n: number) => n.toLocaleString("ko-KR");

export function ogFacts(src: OgSource): OgFacts {
  const series = SERIES_TITLE[src.concept];
  const tone = toneLabel(src.tone, src.concept);
  const days = periodOf(src.stats.dailyCounts)?.days ?? null;
  const score = src.report?.chemistry?.score;
  const chemistry = typeof score === "number" && Number.isInteger(score) && score >= 0 && score <= 100 ? score : null;
  const parts = [`메시지 ${ko(src.stats.total)}개`];
  if (days !== null) parts.push(`함께한 날 ${ko(days)}일`);
  if (chemistry !== null) parts.push(`케미 온도 ${chemistry}°`);
  return {
    title: `${series} · ${tone}`,
    description: parts.join(" · "),
    series,
    tone,
    total: src.stats.total,
    days,
    busiest: src.stats.busiestDay?.count ?? null,
    chemistry,
  };
}

/** 연말결산 미리보기(v4.0)에 들어가는 것. 카톡 서버로 나가므로 순위·이름은 빼고 숫자만 고른다 */
export interface RecapOgFacts {
  /** "2026 우리 방 결산" */
  title: string;
  /** "메시지 12,345개 · 대화한 날 301일 · 최장 연속 45일" */
  description: string;
  total: number;
  activeDays: number;
  streak: number;
  topMonth: number;
}

export function recapOgFacts(r: Recap, concept: OgSource["concept"]): RecapOgFacts {
  return {
    title: recapTitle(r.year, concept),
    description: `메시지 ${ko(r.total)}개 · 대화한 날 ${ko(r.activeDays)}일 · 최장 연속 ${ko(r.streak.days)}일`,
    total: r.total,
    activeDays: r.activeDays,
    streak: r.streak.days,
    topMonth: r.topMonth.month,
  };
}
