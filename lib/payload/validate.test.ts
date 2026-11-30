import { describe, expect, it } from "vitest";
import type { ChatMessage } from "@/lib/parse/parse";
import { buildPayload, type Payload } from "./build";
import { sha256Hex } from "./hash";
import { validatePayload } from "./validate";

const kst = (d: number, h: number, mi: number) => Date.UTC(2026, 9, d, h, mi) - 9 * 3_600_000;

function payload(): Payload {
  const messages: ChatMessage[] = [];
  for (let i = 0; i < 40; i++) {
    const sender = i % 2 ? "P2" : "P1";
    messages.push({ id: i, ts: kst(1 + Math.floor(i / 10), 10, i), sender, kind: "text", text: `메시지 ${i} https://a.kr`, line: i + 1 });
  }
  // 예전 형식(v2.0: 앞 시기 발췌 anchors + 최근 구간 transcript)도 받아야 한다(이 브라우저의 예전 사본으로 [다시 쓰기]).
  // 전부 보낸 페이로드에서 앞 이틀을 anchors로 옮겨 그 모양을 만든다
  const p = buildPayload({ messages, tone: "fact", concept: "couple", kind: "pair", tokenBudget: 1_000_000, tokensPerChar: 1 });
  const lines = p.transcript.split("\n");
  const cut = lines.indexOf("# 2026-10-03");
  const transcript = lines.slice(cut);
  return {
    ...p,
    anchors: lines.slice(0, cut).join("\n"),
    transcript: transcript.join("\n"),
    msgSent: transcript.filter((l) => l.startsWith("m")).length,
  };
}

/** transcript 끝에 같은 시각·다음 msg_id로 줄 하나를 붙이고 msgSent도 늘린다 */
function appendLine(p: Payload, body: string, code = "A", idDelta = 1): Payload {
  const [, id, stamp] = /^m(\d+)\|([^|]+)\|/.exec(p.transcript.split("\n").at(-1)!)!;
  return { ...p, transcript: `${p.transcript}\nm${Number(id) + idDelta}|${stamp}|${code}|${body}`, msgSent: p.msgSent + 1 };
}

const reject = (raw: unknown) => {
  const r = validatePayload(raw);
  return r.ok ? "ok" : r.error;
};

describe("validatePayload", () => {
  it("buildPayload 결과(네트워크를 거친 JSON 포함)를 받는다", () => {
    const p = payload();
    expect(p.anchors).not.toBe("");
    expect(validatePayload(p)).toEqual({ ok: true, payload: p });
    expect(validatePayload(JSON.parse(JSON.stringify(p))).ok).toBe(true);
    expect(validatePayload(appendLine(p, "평범한 본문 | 파이프")).ok).toBe(true);
  });

  it("transcript에 <script> → 거부", () => {
    expect(reject(appendLine(payload(), "<script>alert(1)</script>"))).toMatch(/꺾쇠/);
  });

  it("가리기를 빠뜨린 전화번호 → 거부", () => {
    expect(reject(appendLine(payload(), "내 번호 010-1234-5678"))).toMatch(/가리기/);
  });

  it("maskCounts에 sensitive 키 → 거부", () => {
    const p = payload();
    expect(reject({ ...p, maskCounts: { ...p.maskCounts, sensitive: 1 } })).toMatch(/구조/);
  });

  it("본문의 [링크:사이트]는 통과하고, 가리지 않은 링크는 거부", () => {
    expect(validatePayload(appendLine(payload(), "이거 봐 [링크:youtube.com]")).ok).toBe(true);
    expect(reject(appendLine(payload(), "https://youtube.com/x"))).toMatch(/가리기/);
  });

  it("4MB 초과 → 거부, 1.4M자(4.2MB)가 아니라 1.2M자(3.6MB) 본문은 크기에서 걸리지 않는다", () => {
    expect(reject({ ...payload(), anchors: "가".repeat(1_400_000) })).toMatch(/크기/);
    expect(reject({ ...payload(), anchors: "가".repeat(1_200_000) })).not.toMatch(/크기/);
  });

  it("members 밖의 stats 키 → 거부", () => {
    const p = payload();
    expect(reject({ ...p, stats: { ...p.stats, byPerson: { ...p.stats.byPerson, 김민지: 3 } } })).toMatch(/stats/);
    const monthly = { "2026-10": { ...p.stats.monthly["2026-10"], avgLen: { P1: 1, 김민지: 2 } } };
    expect(reject({ ...p, stats: { ...p.stats, monthly } })).toMatch(/stats/);
  });

  it("v2.8 laughChars: 없어도(예전 페이로드) 받고, 있으면 0 이상 정수이고 키가 members 안이어야 한다", () => {
    const p = payload();
    expect(p.stats.laughChars).toBeDefined();
    expect(reject(p)).toBe("ok");
    const { laughChars: _, ...old } = p.stats;
    expect(reject({ ...p, stats: old })).toBe("ok");
    const [name] = p.members;
    expect(reject({ ...p, stats: { ...p.stats, laughChars: { [name]: 3, 김민지: 1 } } })).toMatch(/stats/);
    expect(reject({ ...p, stats: { ...p.stats, laughChars: { [name]: -1 } } })).toMatch(/구조/);
    expect(reject({ ...p, stats: { ...p.stats, laughChars: { [name]: 1.5 } } })).toMatch(/구조/);
  });

  it("v2.9 화면 전용 통계(밤·글 모양·버릇·읽씹·단어)는 없어도 받고, 있으면 모양과 키(members 안)를 본다", () => {
    const p = payload();
    const [name] = p.members;
    for (const key of ["nightByPerson", "style", "habits", "unanswered", "topWords"] as const) {
      expect(p.stats[key], key).toBeDefined();
      const { [key]: _, ...old } = p.stats;
      expect(reject({ ...p, stats: old }), key).toBe("ok");
      expect(reject({ ...p, stats: { ...p.stats, [key]: { ...p.stats[key], 김민지: p.stats[key]![name] } } }), key).toMatch(/stats/);
    }
    expect(reject({ ...p, stats: { ...p.stats, replyMedianAll: undefined } })).toBe("ok");
    expect(reject({ ...p, stats: { ...p.stats, replyMedianAll: null } })).toBe("ok");
    expect(reject({ ...p, stats: { ...p.stats, style: { [name]: { texts: 1, chars: 1, long: 0 } } } })).toMatch(/구조/);
    expect(reject({ ...p, stats: { ...p.stats, habits: { [name]: { ...p.stats.habits![name], extra: 1 } } } })).toMatch(/구조/);
  });

  it("v2.9 자주 쓰는 단어: 한글·영어 소문자 2~20자 단어와 1 이상 정수, 사람마다 10개까지만. 숫자·기호·꺾쇠가 든 단어는 거부", () => {
    const p = payload();
    const [name] = p.members;
    const words = (list: unknown) => reject({ ...p, stats: { ...p.stats, topWords: { [name]: list } } });
    expect(words([["치킨", 3], ["netflix", 2]])).toBe("ok");
    expect(words(Array.from({ length: 11 }, (_, i) => [`단어${String.fromCharCode(0xac00 + i)}`, 2]))).toMatch(/구조/);
    for (const bad of ["010", "a1", "치킨!", "가", "Netflix", "<b>", "가".repeat(21), "치 킨"]) expect(words([[bad, 2]]), bad).toMatch(/구조|꺾쇠/);
    expect(words([["치킨", 0]])).toMatch(/구조/);
  });

  it("v3.3 호칭·불린 횟수·단짝·월별 키워드: 없어도 받고, 있으면 모양과 키(보낸 사람·대상 모두 members 안)를 본다", () => {
    const p = payload();
    const [a, b] = p.members;
    const ok = (over: object) => reject({ ...p, stats: { ...p.stats, ...over } });
    for (const key of ["nicknames", "called", "replyPairs", "monthKeywords"] as const) {
      expect(p.stats[key], key).toBeDefined();
      const { [key]: _, ...old } = p.stats;
      expect(reject({ ...p, stats: old }), key).toBe("ok");
    }
    expect(ok({ nicknames: { [a]: { [b]: [["찬희야", 3]] } }, called: { [a]: 3 }, replyPairs: { [a]: { [b]: 4 } }, monthKeywords: [{ month: "2026-10", word: "대전", count: 6 }] })).toBe("ok");
    // 뺀 멤버(members 밖)는 보낸 사람·대상·단짝·불린 횟수 어디에도 올 수 없다
    expect(ok({ nicknames: { 김민지: { [b]: [["차니", 5]] } } })).toMatch(/stats/);
    expect(ok({ nicknames: { [a]: { 김민지: [["차니", 5]] } } })).toMatch(/stats/);
    expect(ok({ called: { 김민지: 5 } })).toMatch(/stats/);
    expect(ok({ replyPairs: { 김민지: { [b]: 5 } } })).toMatch(/stats/);
    expect(ok({ replyPairs: { [a]: { 김민지: 5 } } })).toMatch(/stats/);
    // 호칭·키워드는 한글·영어 소문자 단어 모양만, 호칭은 대상마다 3개까지
    for (const bad of ["010", "차니!", "가", "<b>", "Tom"]) {
      expect(ok({ nicknames: { [a]: { [b]: [[bad, 5]] } } }), bad).toMatch(/구조|꺾쇠/);
      expect(ok({ monthKeywords: [{ month: "2026-10", word: bad, count: 5 }] }), bad).toMatch(/구조|꺾쇠/);
    }
    expect(ok({ nicknames: { [a]: { [b]: ["가나", "다라", "마바", "사아"].map((w) => [w, 5]) } } })).toMatch(/구조/);
    expect(ok({ monthKeywords: [{ month: "2026-10", word: "대전", count: 6, extra: 1 }] })).toMatch(/구조/);
  });

  it("concept couple + kind group → 거부", () => {
    expect(reject({ ...payload(), kind: "group" })).toMatch(/concept/);
    expect(reject({ ...payload(), concept: "group", kind: "pair" })).toMatch(/concept/);
    expect(reject({ ...payload(), concept: "group", kind: "group" })).toBe("ok");
  });

  it("members 밖의 발신자, 줄어드는 msg_id, 틀린 줄 형식, 구조 오류 → 거부", () => {
    const p = payload();
    expect(reject(appendLine(p, "안녕", "C"))).toMatch(/범례 밖/);
    expect(reject(appendLine(p, "안녕", "A", 0))).toMatch(/msg_id/);
    expect(reject({ ...p, transcript: `${p.transcript}\n그냥 한 줄` })).toMatch(/줄 형식/);
    expect(reject({ ...p, v: 1 })).toMatch(/구조/);
    expect(reject({ ...p, extra: 1 })).toMatch(/구조/);
    expect(reject({ ...p, maskCounts: { ...p.maskCounts, 김민지: 1 } })).toMatch(/구조/);
    expect(reject(null)).toMatch(/구조/);
  });

  it("이모지 20개 표시 이름(UTF-16 40자)도 받는다", () => {
    const name = "😀".repeat(20);
    const messages: ChatMessage[] = [
      { id: 0, ts: kst(1, 10, 0), sender: name, kind: "text", text: "안녕", line: 1 },
      { id: 1, ts: kst(1, 10, 1), sender: "P2", kind: "text", text: "응", line: 2 },
    ];
    const p = buildPayload({ messages, tone: "fact", concept: "couple", kind: "pair", tokenBudget: 1000, tokensPerChar: 1 });
    expect(reject(p)).toBe("ok");
  });

  it("날짜 헤더 없이 시작하는 메시지 줄 → 거부", () => {
    const p = payload();
    expect(reject({ ...p, transcript: p.transcript.split("\n").slice(1).join("\n") })).toMatch(/날짜 헤더/);
  });

  it("고를 수 있는 말투 5개(fact·warm·show·docu·detective)는 모두 받는다", () => {
    for (const tone of ["fact", "warm", "show", "docu", "detective"]) {
      const out = validatePayload({ ...payload(), tone });
      expect(out.ok, tone).toBe(true);
    }
  });

  it("v2.3: 담임 선생님(warm)으로 합친 예전 말투 record는 새 요청에서 거부(구조)", () => {
    expect(reject({ ...payload(), tone: "record" })).toMatch(/구조/);
  });

  it("tone이 없거나 모르는 값이면, me 키가 있으면, members가 1명이면 → 거부", () => {
    const { tone: _tone, ...noTone } = payload();
    expect(reject(noTone)).toMatch(/구조/);
    expect(reject({ ...payload(), tone: "x" })).toMatch(/구조/);
    expect(reject({ ...payload(), me: "P1" })).toMatch(/구조/);
    expect(reject({ ...payload(), members: ["P1"] })).toMatch(/구조/);
  });

  it("msgSent가 transcript 메시지 수와 다르거나 transcript가 비면 → 거부", () => {
    const p = payload();
    expect(reject({ ...p, msgSent: p.msgSent + 1 })).toMatch(/msgSent/);
    expect(reject({ ...p, transcript: "" })).toMatch(/msgSent/);
    expect(reject({ ...p, transcript: "", msgSent: 0 })).toMatch(/구조/);
  });
});

describe("validatePayload v2.7: 묶음 줄", () => {
  /** transcript 끝에 묶음 줄 하나(m<다음 번호>+<more>)를 붙이고 msgSent를 그 줄이 덮는 수만큼 늘린다 */
  function appendBundle(p: Payload, more: number, body: string, sent = more + 1): Payload {
    const [, id, stamp] = /^m(\d+)\|([^|]+)\|/.exec(p.transcript.split("\n").at(-1)!)!;
    return { ...p, transcript: `${p.transcript}\nm${Number(id) + 1}+${more}|${stamp}|A|${body}`, msgSent: p.msgSent + sent };
  }

  it("칸 수(접은 칸은 ×n만큼)가 머리의 k + 1과 같으면 받고, msgSent는 줄이 덮는 메시지 수다", () => {
    expect(reject(appendBundle(payload(), 2, "가 ¦ 나 ¦ 다"))).toBe("ok");
    expect(reject(appendBundle(payload(), 4, "가 ¦ [사진×3] ¦ ㅋㅋ"))).toBe("ok");
    expect(reject(appendBundle(payload(), 5, "가 ¦ ㅋㅋ×5"))).toBe("ok");
    expect(reject(appendBundle(payload(), 2, "가 ¦ 나 ¦ 다", 1))).toMatch(/msgSent/);
  });

  it("칸 수가 머리와 다르면 → 거부", () => {
    expect(reject(appendBundle(payload(), 3, "가 ¦ 나 ¦ 다"))).toMatch(/묶음/);
    expect(reject(appendBundle(payload(), 1, "가 ¦ [사진×3]"))).toMatch(/묶음/);
  });

  it("다음 줄의 번호는 앞 줄이 덮는 구간 뒤여야 한다", () => {
    const p = appendBundle(payload(), 2, "가 ¦ 나 ¦ 다");
    const [, id] = /^m(\d+)\+/.exec(p.transcript.split("\n").at(-1)!)!;
    const next = (n: number) => ({ ...p, transcript: `${p.transcript}\nm${n}|10:39|B|라`, msgSent: p.msgSent + 1 });
    expect(reject(next(Number(id) + 2))).toMatch(/msg_id/);
    expect(reject(next(Number(id) + 3))).toBe("ok");
  });

  it("머리에 +가 없는 줄(예전 사본)은 본문에 구분자가 있어도 메시지 하나다", () => {
    expect(reject(appendLine(payload(), "가 ¦ 나 ¦ [사진×3]"))).toBe("ok");
  });
});

describe("sha256Hex", () => {
  it("WebCrypto SHA-256 16진수", async () => {
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
