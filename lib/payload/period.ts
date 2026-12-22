// 분석 기간(v3.3 R2): 마지막 메시지 날짜(KST)에서 N개월 전 같은 날 00:00(KST)부터. DOM 없이 브라우저·node 공용.
// 2026-11-30 사용자 최종: 고르는 화면이 없다. 업로드 흐름은 늘 MAX_ANALYSIS_MONTHS(60)를 넘기고, 대화가 그보다 짧으면 전체가 남는다
import type { ChatMessage } from "@/lib/parse/parse";

/** 분석 기간 개월 수(양의 정수). null·생략이면 전체 */
export type SinceMonths = number | null;

const KST_OFFSET_MS = 9 * 3_600_000;

/** lastTs의 KST 날짜에서 months개월 전 같은 날 00:00(KST)의 ts. 그 달에 그 날이 없으면(3/31 → 2월) 그 달 마지막 날 */
export function sinceStart(lastTs: number, months: number): number {
  const d = new Date(lastTs + KST_OFFSET_MS);
  const index = d.getUTCFullYear() * 12 + d.getUTCMonth() - months;
  const year = Math.floor(index / 12);
  const month = index - year * 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Date.UTC(year, month, Math.min(d.getUTCDate(), lastDay)) - KST_OFFSET_MS;
}

/** 시스템 메시지를 뺀 첫·마지막 메시지의 ts. 메시지가 없으면 null */
export function span(messages: readonly ChatMessage[]): { first: number; last: number } | null {
  let first = Infinity;
  let last = -Infinity;
  for (const m of messages) {
    if (m.sender === null || m.kind === "system") continue;
    if (m.ts < first) first = m.ts;
    if (m.ts > last) last = m.ts;
  }
  return last < first ? null : { first, last };
}

/** since개월보다 앞의 메시지를 뺀다(null이면 그대로). 시스템 메시지도 같은 기준으로 거른다 */
export function filterSince<T extends ChatMessage>(messages: readonly T[], since: SinceMonths | undefined): T[] {
  if (since === null || since === undefined) return [...messages];
  const s = span(messages);
  if (!s) return [...messages];
  const from = sinceStart(s.last, since);
  return messages.filter((m) => m.ts >= from);
}

/** 그해의 ts 범위 [from, to): KST 1월 1일 00:00 ~ 다음 해 1월 1일 00:00 전 */
export function yearRange(year: number): { from: number; to: number } {
  return { from: Date.UTC(year, 0, 1) - KST_OFFSET_MS, to: Date.UTC(year + 1, 0, 1) - KST_OFFSET_MS };
}

/** 그해 메시지만(v4.0 연말결산). 시스템 메시지도 같은 기준으로 거른다 */
export function filterYear<T extends ChatMessage>(messages: readonly T[], year: number): T[] {
  const { from, to } = yearRange(year);
  return messages.filter((m) => m.ts >= from && m.ts < to);
}

/** 그해가 아니라 빠지는 메시지 수(시스템 메시지는 세지 않는다). 확인 화면의 '기간' 안내 줄 */
export function cutOutsideYear(messages: readonly ChatMessage[], year: number): number {
  const { from, to } = yearRange(year);
  let n = 0;
  for (const m of messages) if (m.sender !== null && m.kind !== "system" && (m.ts < from || m.ts >= to)) n++;
  return n;
}

/** 그해 앞에도 메시지가 있으면 대화 전체 첫 메시지의 ts, 아니면 null(trimmedStart의 한 해판) */
export function startBeforeYear(messages: readonly ChatMessage[], year: number): number | null {
  const s = span(messages);
  return s && s.first < yearRange(year).from ? s.first : null;
}

/** since개월 기간 앞이라 빠지는 메시지 수(시스템 메시지는 세지 않는다). 대화가 그보다 짧으면 0 — 확인 화면의 '기간' 안내 줄 */
export function cutBefore(messages: readonly ChatMessage[], since: number): number {
  const s = span(messages);
  if (!s) return 0;
  const from = sinceStart(s.last, since);
  let n = 0;
  for (const m of messages) if (m.sender !== null && m.kind !== "system" && m.ts < from) n++;
  return n;
}

/**
 * since개월 기간 앞에도 메시지가 있으면(대화가 기간보다 길어 앞을 잘랐으면) 대화 전체 첫 메시지의 ts, 아니면 null(since가 null·생략이어도 null).
 * 페이로드의 chatStart: 모델이 기간 시작을 방이 생긴 때로 쓰지 않게 알린다
 */
export function trimmedStart(messages: readonly ChatMessage[], since: SinceMonths | undefined): number | null {
  if (since === null || since === undefined) return null;
  const s = span(messages);
  if (!s) return null;
  return s.first < sinceStart(s.last, since) ? s.first : null;
}
