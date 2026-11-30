// v3.3 R3: 대화 전체가 안 들어가 고를 때 같은 예산을 더 알차게(긴 글 자르기·같은 글 접기·멤버 최소 몫·최근 가중치)와 비밀번호 가리기
import { describe, expect, it } from "vitest";
import { MEMBER_FLOOR, TEXT_MAX_CHARS } from "@/lib/config";
import type { ChatMessage } from "@/lib/parse/parse";
import { buildPayload, buildPayloadForBudget, memberCodes, payloadIndex, payloadTokens, readBlock } from "./build";
import { validatePayload } from "./validate";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const kst = (y: number, mo: number, d: number, h = 0, mi = 0) => Date.UTC(y, mo - 1, d, h, mi) - 9 * HOUR;

type Raw = [sender: string, ts: number, text: string];
const chat = (rows: Raw[]): ChatMessage[] =>
  rows
    .map(([sender, ts, text]) => ({ sender, ts, text }))
    .sort((a, b) => a.ts - b.ts)
    .map((r, id) => ({ id, ts: r.ts, sender: r.sender, kind: "text" as const, text: r.text, line: id + 1 }));

const build = (messages: ChatMessage[], tokenBudget: number) =>
  buildPayload({ messages, tone: "fact", concept: "group", kind: "group", tokenBudget, tokensPerChar: 1 });

/** 시드가 같으면 같은 수열 */
function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** 6명이 12개월 동안 활발히, 둘(Q1·Q2)은 가끔. 글은 모두 서로 다르다 */
function quietRoom(): ChatMessage[] {
  const rand = rng(11);
  const rows: Raw[] = [];
  for (let d = 0; d < 360; d++) {
    for (let k = 0; k < 60; k++) {
      const who = Math.floor(rand() * 6);
      rows.push([`A${who}`, kst(2025, 12, 1, 8) + d * DAY + k * 600_000, `활발한 ${who}의 말 ${d}-${k} ${"가나다라마바사".repeat(1 + Math.floor(rand() * 3))}`]);
    }
    if (d % 3 === 0) rows.push([d % 6 === 0 ? "Q1" : "Q2", kst(2025, 12, 1, 22) + d * DAY, `조용한 사람 ${d}일째 조금 긴 이야기를 해 봅니다`]);
  }
  return chat(rows);
}

const lineCounts = (p: ReturnType<typeof build>) => {
  const codes = memberCodes(p.members);
  const counts = new Map<string, number>();
  for (const l of readBlock(p.transcript)) if (l.type === "message") counts.set(p.members[codes.indexOf(l.code)], (counts.get(p.members[codes.indexOf(l.code)]) ?? 0) + 1);
  return counts;
};

describe("멤버 최소 몫", () => {
  const messages = quietRoom();
  const q1 = messages.filter((m) => m.sender === "Q1").length;

  it("조용한 멤버도 MEMBER_FLOOR줄(있는 만큼)이 transcript에 든다. 예산·검증은 그대로", () => {
    for (const budget of [150_000, 300_000]) {
      const p = build(messages, budget);
      expect(p.msgSent).toBeLessThan(p.msgTotal);
      expect(payloadTokens(p, 1).text).toBeLessThanOrEqual(budget);
      expect(validatePayload(p).ok).toBe(true);
      const counts = lineCounts(p);
      for (const q of ["Q1", "Q2"]) expect([budget, q, (counts.get(q) ?? 0) >= Math.min(MEMBER_FLOOR, q1)]).toEqual([budget, q, true]);
      expect(readBlock(p.transcript).at(-1)).toMatchObject({ type: "message", id: messages.at(-1)!.id });
    }
  });

  it("조용한 멤버의 줄은 기간 전체에 퍼져 있다(앞·뒤 반년에 각각)", () => {
    const p = build(messages, 150_000);
    const codes = memberCodes(p.members);
    const code = codes[p.members.indexOf("Q1")];
    const days = readBlock(p.transcript).flatMap((l) => (l.type === "message" && l.code === code && l.header ? [l.header] : []));
    expect(days.some((d) => d < "2026-06-01")).toBe(true);
    expect(days.some((d) => d >= "2026-06-01")).toBe(true);
  });

  it("글 줄이 MEMBER_FLOOR보다 적은 멤버는 있는 만큼 전부 든다", () => {
    const few = [...messages, ...chat([["Z", kst(2026, 3, 1), "한 줄"], ["Z", kst(2026, 4, 1), "두 줄"]]).map((m) => ({ ...m, id: 1e6 + m.id }))].sort((a, b) => a.ts - b.ts).map((m, id) => ({ ...m, id }));
    const p = build(few, 150_000);
    expect(lineCounts(p).get("Z")).toBe(2);
  });
});

describe("최근 쪽에 조금 더", () => {
  it("글 양이 같은 달들에서 최근 달이 오래된 달보다 더 많이 든다. 모든 달은 든다", () => {
    const rand = rng(3);
    const rows: Raw[] = [];
    for (let d = 0; d < 360; d++) for (let k = 0; k < 80; k++) rows.push([`A${k % 3}`, kst(2025, 12, 1, 8) + d * DAY + k * 300_000, `이야기 ${d}-${k} ${"가".repeat(5 + Math.floor(rand() * 20))}`]);
    const p = build(chat(rows), 400_000);
    const perMonth = new Map<string, number>();
    for (const l of readBlock(p.transcript)) if (l.type === "message" && l.header) perMonth.set(l.header.slice(0, 7), (perMonth.get(l.header.slice(0, 7)) ?? 0) + 1 + l.more);
    const months = [...perMonth.keys()].sort();
    expect(months.length).toBeGreaterThanOrEqual(12);
    // 가장 최근 구간(꼬리)을 빼려고 마지막 달은 보지 않는다. 앞 3개월 합 < 뒤 3개월 합
    const sum = (ms: string[]) => ms.reduce((n, m) => n + perMonth.get(m)!, 0);
    expect(sum(months.slice(0, 3))).toBeLessThan(sum(months.slice(-4, -1)));
  });
});

describe("긴 글 자르기", () => {
  it("고를 때만 TEXT_MAX_CHARS 넘는 글을 앞부분 + …로 자르고, 근거 번호는 자른 본문 기준으로 맞는다", () => {
    const rows: Raw[] = [];
    for (let d = 0; d < 200; d++) for (let k = 0; k < 30; k++) rows.push([`A${k % 2}`, kst(2026, 1, 1, 8) + d * DAY + k * 600_000, d % 10 === 0 && k === 0 ? "공지 ".concat("이번 주 모임 안내입니다 ".repeat(60)) : `짧은 말 ${d}-${k}`]);
    const messages = chat(rows);
    const full = build(messages, 10_000_000);
    expect(full.transcript).toContain("이번 주 모임 안내입니다 ".repeat(60).slice(0, 100));
    expect(Math.max(...full.transcript.split("\n").map((l) => l.length))).toBeGreaterThan(TEXT_MAX_CHARS + 50);

    const p = build(messages, 40_000);
    expect(p.msgSent).toBeLessThan(p.msgTotal);
    expect(validatePayload(p).ok).toBe(true);
    const idx = payloadIndex(p);
    const byId = new Map(messages.map((m) => [`m${m.id}`, m]));
    let cut = 0;
    for (const [ref, e] of idx) {
      const m = byId.get(ref)!;
      expect(e.sender).toBe(m.sender);
      if (e.text !== m.text) {
        cut++;
        expect(e.text.endsWith("…")).toBe(true);
        expect(m.text.startsWith(e.text.slice(0, -1))).toBe(true);
        expect(e.text.length).toBeLessThanOrEqual(TEXT_MAX_CHARS + 1);
      }
    }
    expect(cut).toBeGreaterThan(0);
  });
});

describe("같은 글 반복 접기", () => {
  it("같은 사람이 같은 분에 같은 글을 연달아 보낸 것은 글×n 한 칸이고, 첫 메시지는 근거로 쓸 수 있다", () => {
    const rows: Raw[] = [];
    for (let d = 0; d < 300; d++) {
      const t = kst(2026, 1, 1, 9) + d * DAY;
      rows.push(["A", t, `안녕 ${d}`], ["A", t + 1000, "살려줘"], ["A", t + 2000, "살려줘"], ["A", t + 3000, "살려줘"], ["B", t + 70_000, `응 ${d}`]);
    }
    const messages = chat(rows);
    const p = build(messages, 12_000);
    expect(p.msgSent).toBeLessThan(p.msgTotal);
    expect(validatePayload(p).ok).toBe(true);
    expect(p.transcript).toContain("살려줘×3");
    expect(p.transcript).not.toContain("살려줘 ¦ 살려줘");
    const idx = payloadIndex(p);
    const folded = readBlock(p.transcript).find((l) => l.type === "message" && l.body.includes("살려줘×3"));
    if (folded?.type !== "message") throw new Error("접은 줄이 없다");
    // 접은 글의 첫 메시지는 번호로 되짚을 수 있고(본문 일치), 이어지는 둘은 그 칸이 덮는다
    const parts = folded.body.split(" ¦ ");
    const at = parts.indexOf("살려줘×3");
    expect(idx.get(`m${folded.id + at}`)?.text).toBe("살려줘");
    expect(folded.more + 1).toBe(parts.length - 1 + 3);
  });

  it("다 들어가면 접지 않는다(글을 있는 그대로 보낸다)", () => {
    const rows: Raw[] = [["A", kst(2026, 1, 1, 9), "살려줘"], ["A", kst(2026, 1, 1, 9) + 1000, "살려줘"], ["B", kst(2026, 1, 1, 9) + 70_000, "응"]];
    const p = build(chat(rows), 10_000);
    expect(p.transcript).not.toContain("×");
  });

  it("글 속 ×숫자는 접은 표시로 읽히지 않게 x로 바뀐다(묶음 칸 수가 맞는다)", () => {
    const rows: Raw[] = [];
    for (let d = 0; d < 300; d++) {
      const t = kst(2026, 1, 1, 9) + d * DAY;
      rows.push(["A", t, `3×3 ${d}`], ["A", t + 1000, "3×3"], ["B", t + 2000, "ㅇㅋ×2"]);
    }
    const p = build(chat(rows), 12_000);
    expect(p.msgSent).toBeLessThan(p.msgTotal);
    expect(validatePayload(p).ok).toBe(true);
  });
});

describe("비밀번호가 든 대화", () => {
  it("transcript에는 [비번]만 있고 maskCounts.password가 센다", () => {
    const rows: Raw[] = [["A", kst(2026, 1, 1, 9), "범스바 비번 120958*"], ["B", kst(2026, 1, 1, 9, 5), "도어락 4521# 야"], ["A", kst(2026, 1, 1, 9, 6), "2024년 12000원"]];
    const p = build(chat(rows), 10_000);
    expect(p.transcript).not.toContain("120958");
    expect(p.transcript).not.toContain("4521");
    expect(p.transcript).toContain("범스바 비번 [비번]");
    expect(p.transcript).toContain("2024년 12000원");
    expect(p.maskCounts.password).toBe(2);
    expect(validatePayload(p).ok).toBe(true);
  });
});

describe("예산 빌더(Sonnet 500K)에서도 불변식이 유지된다", () => {
  it("큰 대화: 예산 이하, 마지막 메시지로 끝, validatePayload 통과, 413 재빌드도 통과", () => {
    const messages = quietRoom();
    const input = { messages, concept: "group" as const, kind: "group" as const, tone: "fact" as const, tokensPerChar: 1 };
    for (const inputBudget of [60_000, 120_000]) {
      const p = buildPayloadForBudget({ ...input, inputBudget });
      expect(validatePayload(p).ok).toBe(true);
      expect(readBlock(p.transcript).at(-1)).toMatchObject({ type: "message" });
      const smaller = buildPayloadForBudget({ ...input, inputBudget: Math.floor(inputBudget * 0.95) });
      expect(validatePayload(smaller).ok).toBe(true);
      expect(payloadTokens(smaller, 1).text).toBeLessThanOrEqual(payloadTokens(p, 1).text);
    }
  });
});

describe("큰 1:1 대화(리뷰 I3)", () => {
  it("20만 개 대화에서 멤버 최소 몫 계산이 제곱으로 느려지지 않는다(시간 상한)", () => {
    const rand = rng(5);
    const rows: Raw[] = [];
    for (let i = 0; i < 200_000; i++) rows.push([i % 2 === 0 ? "민지" : "철수", kst(2022, 1, 1) + i * 600_000, `말 ${i} ${"가나다".repeat(1 + Math.floor(rand() * 3))}`]);
    const messages = chat(rows);
    const t0 = performance.now();
    const p = buildPayload({ messages, tone: "fact", concept: "couple", kind: "pair", tokenBudget: 200_000, tokensPerChar: 1 });
    const ms = performance.now() - t0;
    expect(p.members.length).toBe(2);
    // 고치기 전에는 같은 입력이 10초를 넘었다(줄마다 배열을 통째로 복사). 느린 CI도 넘지 않을 만큼 넉넉하게 둔다
    expect(ms).toBeLessThan(8000);
  }, 30_000);
});
