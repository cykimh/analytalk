import { describe, expect, it } from "vitest";
import type { ChatMessage } from "@/lib/parse/parse";
import { buildPayload, buildPayloadForBudget } from "./build";
import { MAX_ANALYSIS_MONTHS } from "@/lib/config";
import { cutBefore, filterSince, sinceStart, trimmedStart } from "./period";
import { validatePayload } from "./validate";

const kst = (y: number, mo: number, d: number, h = 0, mi = 0) => Date.UTC(y, mo - 1, d, h, mi) - 9 * 3_600_000;
const msg = (id: number, ts: number, sender: string | null = id % 2 ? "P1" : "P2", text = `말${id}`): ChatMessage => ({
  id,
  ts,
  sender,
  kind: sender === null ? "system" : "text",
  text,
  line: id + 1,
});

/** 시작일부터 며칠에 하나씩, 두 사람이 번갈아 */
function span(from: [number, number, number], to: [number, number, number], everyDays = 3): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (let ts = kst(...from, 12); ts <= kst(...to, 12); ts += everyDays * 86_400_000) out.push(msg(out.length, ts));
  return out;
}

describe("sinceStart", () => {
  it("마지막 날짜에서 N개월 전 같은 날 00:00(KST)", () => {
    expect(sinceStart(kst(2026, 11, 30, 21, 15), 3)).toBe(kst(2026, 8, 30));
    expect(sinceStart(kst(2026, 11, 30, 0, 0), 12)).toBe(kst(2025, 11, 30));
    expect(sinceStart(kst(2026, 2, 10, 23, 59), 3)).toBe(kst(2025, 11, 10));
  });
  it("그 달에 그 날이 없으면 그 달 마지막 날", () => {
    expect(sinceStart(kst(2026, 5, 31, 10), 3)).toBe(kst(2026, 2, 28));
    expect(sinceStart(kst(2024, 5, 31, 10), 3)).toBe(kst(2024, 2, 29));
  });
});

describe("cutBefore(v3.3 최종: 고르지 않고 최근 60개월)", () => {
  it("상수는 60개월", () => {
    expect(MAX_ANALYSIS_MONTHS).toBe(60);
  });
  it("6년 치: 최근 5년 앞의 메시지 수", () => {
    const m = span([2020, 11, 1], [2026, 11, 30]);
    const from = kst(2021, 11, 30);
    expect(sinceStart(kst(2026, 11, 30, 12), MAX_ANALYSIS_MONTHS)).toBe(from);
    const n = m.filter((x) => x.ts < from).length;
    expect(n).toBeGreaterThan(100);
    expect(cutBefore(m, MAX_ANALYSIS_MONTHS)).toBe(n);
    expect(filterSince(m, MAX_ANALYSIS_MONTHS)).toHaveLength(m.length - n);
  });
  it("5년 이하는 0(전체)", () => {
    expect(cutBefore(span([2021, 12, 1], [2026, 11, 30]), MAX_ANALYSIS_MONTHS)).toBe(0);
    expect(cutBefore([], MAX_ANALYSIS_MONTHS)).toBe(0);
  });
  it("시스템 메시지는 세지 않는다(기간 계산에도)", () => {
    const m = [msg(0, kst(2015, 1, 1), null), ...span([2026, 10, 1], [2026, 11, 30]).map((x, i) => ({ ...x, id: i + 1 }))];
    expect(cutBefore(m, MAX_ANALYSIS_MONTHS)).toBe(0);
  });
});

describe("trimmedStart·chatStart(앞을 자른 기간이면 대화 전체 첫 날을 모델에게 알린다)", () => {
  it("기간 앞에 메시지가 있을 때만 대화 전체 첫 메시지 ts(시스템 메시지는 빼고), 아니면 null", () => {
    const six = span([2020, 11, 1], [2026, 11, 30]);
    expect(trimmedStart(six, MAX_ANALYSIS_MONTHS)).toBe(six[0].ts);
    expect(trimmedStart(six, null)).toBeNull();
    expect(trimmedStart(six, undefined)).toBeNull();
    expect(trimmedStart(span([2021, 12, 1], [2026, 11, 30]), MAX_ANALYSIS_MONTHS)).toBeNull();
    expect(trimmedStart([], MAX_ANALYSIS_MONTHS)).toBeNull();
    const sysOnly = [msg(0, kst(2015, 1, 1), null), ...span([2026, 10, 1], [2026, 11, 30]).map((x, i) => ({ ...x, id: i + 1 }))];
    expect(trimmedStart(sysOnly, MAX_ANALYSIS_MONTHS)).toBeNull();
  });

  it("페이로드: 자른 기간이면 chatStart(KST 날짜)가 있고 검증을 지난다. 전체면 chatStart가 없다", () => {
    const six = span([2020, 11, 1], [2026, 11, 30]);
    const base = { messages: six, concept: "group" as const, kind: "group" as const, tone: "fact" as const, tokensPerChar: 1 };
    const cut = buildPayloadForBudget({ ...base, inputBudget: 200_000, sinceMonths: MAX_ANALYSIS_MONTHS });
    expect(cut.chatStart).toBe("2020-11-01");
    expect(cut.period.start > "2021-11-20" && cut.period.start < "2021-12-10").toBe(true); // 마지막 메시지에서 60개월 전 무렵
    expect(validatePayload(cut).ok).toBe(true);
    const whole = buildPayloadForBudget({ ...base, inputBudget: 200_000 });
    expect("chatStart" in whole).toBe(false);
    const short = buildPayloadForBudget({ ...base, messages: span([2023, 1, 1], [2026, 11, 30]), inputBudget: 200_000, sinceMonths: MAX_ANALYSIS_MONTHS });
    expect("chatStart" in short).toBe(false);
  });

  it("검증: chatStart가 기간 시작과 같거나 뒤면 막는다", () => {
    const six = span([2020, 11, 1], [2026, 11, 30]);
    const p = buildPayloadForBudget({ messages: six, concept: "group", kind: "group", tone: "fact", tokensPerChar: 1, inputBudget: 200_000, sinceMonths: MAX_ANALYSIS_MONTHS });
    expect(validatePayload({ ...p, chatStart: p.period.start }).ok).toBe(false);
  });
});

describe("분석 기간으로 페이로드 만들기", () => {
  const messages = span([2023, 12, 1], [2026, 11, 30], 1);
  const base = { messages, concept: "group" as const, kind: "group" as const, tone: "fact" as const, tokensPerChar: 1 };

  it("통계·transcript·msgTotal·period가 모두 그 기간이다", () => {
    const all = buildPayload({ ...base, tokenBudget: 10_000_000 });
    const p = buildPayload({ ...base, tokenBudget: 10_000_000, sinceMonths: 3 });
    expect(p.period).toEqual({ start: "2026-08-30", end: "2026-11-30" });
    const inRange = messages.filter((m) => m.ts >= kst(2026, 8, 30));
    expect(p.msgTotal).toBe(inRange.length);
    expect(p.stats.total).toBe(inRange.length);
    expect(p.msgSent).toBe(inRange.length);
    expect(all.msgTotal).toBe(messages.length);
    expect(Object.keys(p.stats.dailyCounts).every((d) => d >= "2026-08-30")).toBe(true);
    expect(p.transcript.split("\n")[0]).toBe("# 2026-08-30");
    expect(validatePayload(p).ok).toBe(true);
  });

  it("전체(null)는 생략과 같다", () => {
    const a = buildPayload({ ...base, tokenBudget: 10_000_000, sinceMonths: null });
    const b = buildPayload({ ...base, tokenBudget: 10_000_000 });
    expect(a).toEqual(b);
  });

  it("예산 빌더·작은 예산(고르기)에서도 그 기간 안에서 고르고 모든 달이 든다", () => {
    const p = buildPayloadForBudget({ ...base, inputBudget: 16_000, sinceMonths: 6 });
    expect(p.period.start).toBe("2026-05-30");
    expect(p.msgSent).toBeLessThan(p.msgTotal);
    const months = new Set(p.transcript.split("\n").filter((l) => l.startsWith("# ")).map((l) => l.slice(2, 9)));
    expect([...months].sort()).toEqual(["2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]);
    expect(validatePayload(p).ok).toBe(true);
  });

  it("그 기간에 말한 사람만 members에 든다", () => {
    const rows = [...span([2024, 1, 1], [2024, 2, 1]).map((m) => ({ ...m, sender: "옛친구" })), ...span([2026, 10, 1], [2026, 11, 30])];
    const p = buildPayload({ ...base, messages: rows.map((m, id) => ({ ...m, id })), tokenBudget: 1e7, sinceMonths: 3 });
    expect([...p.members].sort()).toEqual(["P1", "P2"]);
  });

  it("filterSince는 원본을 바꾸지 않는다", () => {
    const copy = [...messages];
    filterSince(messages, 3);
    expect(messages).toEqual(copy);
  });
});
