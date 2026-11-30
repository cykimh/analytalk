// 분석 기간(v3.3 R2): 마지막 메시지 날짜(KST)에서 N개월 전 같은 날 00:00(KST)부터. DOM 없이 브라우저·node 공용.
import type { ChatMessage } from "@/lib/parse/parse";

/** 분석 기간 개월 수. null이면 전체 */
export type SinceMonths = 3 | 6 | 12 | null;
/** 고를 수 있는 기간(긴 것부터). 대화가 그보다 짧으면 그 선택지는 없다 */
export const SINCE_CHOICES = [12, 6, 3] as const;
/** 대화가 이 개월 수보다 길면 기본값은 최근 이만큼 */
export const DEFAULT_SINCE_MONTHS = 12;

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
function span(messages: readonly ChatMessage[]): { first: number; last: number } | null {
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

/** 확인 화면에 보일 기간 선택지(대화보다 짧은 것만, 긴 것부터)와 기본값 */
export function periodChoices(messages: readonly ChatMessage[]): { options: Exclude<SinceMonths, null>[]; fallback: SinceMonths } {
  const s = span(messages);
  const options = s ? SINCE_CHOICES.filter((n) => s.first < sinceStart(s.last, n)) : [];
  return { options: [...options], fallback: options.includes(DEFAULT_SINCE_MONTHS) ? DEFAULT_SINCE_MONTHS : null };
}
