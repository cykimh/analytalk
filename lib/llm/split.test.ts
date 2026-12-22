// v3.3: 개인별 호출 n개(v3.15: 사람 2명씩, 많아야 6개)를 돌리고 합친다. 실제 API는 부르지 않는다(가짜 fetch).
import { describe, expect, it } from "vitest";
import { buildPayload, type Payload } from "@/lib/payload/build";
import { blockStop, delta, fakeAnthropic, messageDelta, messageStart, messageStop, partsOf, type Reply, reportJson, staged, textStart, whole } from "@/test/generation";
import { syntheticGroupChat } from "@/test/syntheticChat";
import { buildRequests, type CallPart, isPeoplePart, peopleOrder } from "./prompt";
import { mergeReportCalls, runReportCalls } from "./split";

/** 16명 × 30개월(사람마다 30개 이상): 개인별 12명(2명씩 6호출) + 그 밖의 4명 */
const payload: Payload = buildPayload({ messages: syntheticGroupChat(16, 30), tone: "fact", concept: "group", kind: "group", tokenBudget: 1_000_000, tokensPerChar: 1 });
const order = peopleOrder(payload);
const names = (who: number[]) => who.map((i) => payload.members[i]);
const blank = { reading_notes: [], headline: "", dek: "" };

const person = (name: string, title = `${name.slice(-2)} 반장`) => ({
  part: "nag_cards",
  icon: "🙄",
  title: `${name} 카드`,
  about: name,
  paragraphs: [{ key: "p1", text: `${name}는 저녁마다 먼저 말을 꺼냈다`, evidence_ids: [] }],
  evidence: [],
  persona: {
    title,
    intro: `${name}는 저녁형`,
    traits: { communication: "짧다", emotion: "", humor: "", energy: "" },
    interests: [],
    values: [],
    quotes: [],
    hidden: "",
    tip: "",
  },
});
const othersSection = (who: string[]) => ({
  part: "nag_others",
  icon: "👥",
  title: "그 밖의 멤버",
  about: "group",
  paragraphs: who.map((n, i) => ({ key: `p${i + 1}`, text: `${n}는 가끔 나타나 한마디씩 했다`, evidence_ids: [] })),
  evidence: [],
  persona: null,
});
const block = (part: string) => ({ part, icon: "🌙", title: part, about: "group", paragraphs: [{ key: "p1", text: "방 전체가 저녁마다 모였다", evidence_ids: [] }], evidence: [], persona: null });

describe("v3.3 개인별 호출 n개 돌리고 합치기", () => {
  it("전제: 개인별 12명(2명씩 여섯) + 그 밖의 4명, 호출 8개", () => {
    expect(order.persons).toHaveLength(12);
    expect(order.others).toHaveLength(4);
    const calls = buildRequests(payload);
    expect(calls.map((c) => c.part)).toEqual(["intro", "people", "people_2", "people_3", "people_4", "people_5", "people_6", "outro"]);
    expect(calls.filter((c) => isPeoplePart(c.part)).map((c) => c.people)).toEqual([0, 2, 4, 6, 8, 10].map((k) => names(order.persons.slice(k, k + 2))));
  });

  it("①의 message_start 뒤에 나머지 일곱을 동시에 시작하고, 섹션을 ①→②(여섯)→③ 순서로 합친다. 별명 칩·그 밖의 멤버·호출마다 결과가 남는다", async () => {
    const calls = buildRequests(payload);
    const people = calls.filter((c) => isPeoplePart(c.part));
    const replies: Partial<Record<CallPart, ReturnType<typeof whole>>> = {
      intro: whole(JSON.stringify(reportJson({ sections: [block("nag_open")] }))),
      outro: whole(JSON.stringify(reportJson({ ...blank, sections: [block("nag_last")] }))),
    };
    people.forEach((c, k) => {
      const sections: unknown[] = c.people.map((n) => person(n));
      // 둘째 호출은 셋째 호출이 맡은 사람까지 썼다 → 뺀다(off_stage)
      if (k === 1) sections.push(person(people[2].people[0], "남의 몫"));
      if (k === people.length - 1) sections.push(othersSection(names(order.others)));
      replies[c.part] = whole(JSON.stringify(reportJson({ ...blank, sections })));
    });
    const { client, streams } = fakeAnthropic(staged(payload, replies));
    const results = await runReportCalls(client, calls, { deadlineAt: Date.now() + 60_000, now: Date.now, retryWindowMs: 60_000, onNotes: () => {} });
    const partOf = partsOf(payload);
    expect(streams.map((s) => partOf(s.body))[0]).toBe("intro");
    expect(new Set(streams.map((s) => partOf(s.body)))).toEqual(new Set(calls.map((c) => c.part)));
    expect(results.map((r) => r.r?.kind)).toEqual(Array(8).fill("ok"));

    const merged = mergeReportCalls(payload, results);
    expect(merged.status).toBe("done");
    const c = merged.content!;
    expect(c.sections.map((s) => s.about)).toEqual(["group", ...names(order.persons), "group", "group"]);
    expect(c.sections.map((s) => s.part)).toEqual(["nag_open", ...order.persons.map(() => "nag_cards"), "nag_others", "nag_last"]);
    // 별명 칩은 그 사람을 맡은 호출의 것만(남의 몫은 빠졌다)
    expect(c.sections.filter((s) => s.persona).map((s) => s.persona!.title)).toEqual(names(order.persons).map((n) => `${n.slice(-2)} 반장`));
    expect(c.checks).toMatchObject({ calls: { intro: "ok", people: "ok", people_2: "ok", people_3: "ok", people_4: "ok", people_5: "ok", people_6: "ok", outro: "ok" }, off_stage: 1 });
    // usage는 호출 여덟을 모두 더한다
    expect(merged.usage?.input_tokens).toBe(800);
  });

  it("리뷰 M5: 그 밖의 멤버 섹션은 마지막 호출만 쓴다. 다른 호출이 쓴 것·두 번째 것은 빠지고, 그 밖의 멤버의 사람 섹션도 마지막 호출 몫이다", async () => {
    const calls = buildRequests(payload);
    const people = calls.filter((c) => isPeoplePart(c.part));
    // 마지막 호출만 others가 비지 않고, 그 호출의 구성에만 others가 든다
    expect(people.map((c) => c.others.length > 0)).toEqual([false, false, false, false, false, true]);
    expect(people.map((c) => c.stages)).toEqual([["people"], ["people"], ["people"], ["people"], ["people"], ["people", "others"]]);
    const [first, second] = people;
    const replies: Partial<Record<CallPart, ReturnType<typeof whole>>> = {
      intro: whole(JSON.stringify(reportJson({ sections: [block("nag_open")] }))),
      outro: whole(JSON.stringify(reportJson({ ...blank, sections: [block("nag_last")] }))),
    };
    people.forEach((c, k) => {
      const sections: unknown[] = c.people.map((n) => person(n));
      // 첫째 호출이 그 밖의 멤버 섹션을 따로 썼다(뺀다) · 둘째 호출이 그 밖의 멤버 한 명에게 사람 섹션을 썼다(마지막 호출 몫이라 뺀다)
      if (c === first) sections.push(othersSection(names(order.others)));
      if (c === second) sections.push(person(names(order.others)[0], "남의 몫"));
      if (k === people.length - 1) sections.push(othersSection(names(order.others)), othersSection(["둘째"]));
      replies[c.part] = whole(JSON.stringify(reportJson({ ...blank, sections })));
    });
    const { client } = fakeAnthropic(staged(payload, replies));
    const results = await runReportCalls(client, calls, { deadlineAt: Date.now() + 60_000, now: Date.now, retryWindowMs: 60_000, onNotes: () => {} });
    const merged = mergeReportCalls(payload, results);
    expect(merged.status).toBe("done");
    const c = merged.content!;
    expect(c.sections.filter((s) => s.part === "nag_others")).toHaveLength(1);
    expect(c.sections.map((s) => s.about)).toEqual(["group", ...names(order.persons), "group", "group"]);
    expect(c.sections.find((s) => s.part === "nag_others")!.paragraphs.map((p) => p.text)).toEqual(names(order.others).map((n) => `${n}는 가끔 나타나 한마디씩 했다`));
    expect(c.checks?.off_stage).toBe(3);
  });

  it("사람 카드의 about이 별명이거나 group이면, 그 호출에서 카드가 없는 사람이 하나일 때만 그 사람의 카드로 본다", async () => {
    const calls = buildRequests(payload);
    const run = async (abouts: (string | null)[]) => {
      const replies = Object.fromEntries(calls.slice(1, -1).map((c, k) => [c.part, whole(JSON.stringify(reportJson({ ...blank, sections: c.people.map((n, i) => ({ ...person(n), about: (k === 0 && abouts[i]) || n })) })))]));
      const { client } = fakeAnthropic(staged(payload, { ...replies, intro: whole(JSON.stringify(reportJson({ sections: [block("nag_open")] }))), outro: whole(JSON.stringify(reportJson({ ...blank, sections: [block("nag_last")] }))) }));
      const merged = mergeReportCalls(payload, await runReportCalls(client, calls, { deadlineAt: Date.now() + 60_000, now: Date.now, retryWindowMs: 60_000, onNotes: () => {} }));
      return merged.content!.sections.filter((x) => calls[1].people.some((n) => x.title === `${n} 카드`)).map((x) => [x.about, !!x.persona]);
    };
    const [a, b] = calls[1].people;
    expect(await run([null, "별명이"])).toEqual([[a, true], [b, true]]);
    expect(await run(["group", null])).toEqual([[a, true], [b, true]]);
    // 둘 다 모르면 누구 것인지 알 수 없어 그대로 둔다
    expect((await run(["별명이", "딴별명"])).every(([about]) => about === "group")).toBe(true);
  });

  it("스키마에 못 맞춰 멈춘 호출(Sonnet 5.6)은 끝난 섹션만 살리고, 길이 초과(max_tokens)가 아니라 invalid_output으로 남긴다", async () => {
    const calls = buildRequests(payload);
    const cut = (stop: string) => whole(JSON.stringify(reportJson({ ...blank, sections: calls[1].people.map((n) => person(n)) })).slice(0, -2), { stop });
    const people = Object.fromEntries(calls.slice(1, -1).map((c) => [c.part, whole(JSON.stringify(reportJson({ ...blank, sections: c.people.map((n) => person(n)) })))]));
    const ends = { intro: whole(JSON.stringify(reportJson({ sections: [block("nag_open")] }))), outro: whole(JSON.stringify(reportJson({ ...blank, sections: [block("nag_last")] }))) };
    const codes = [];
    for (const stop of ["schema_enforcement_failed", "max_tokens"]) {
      const { client } = fakeAnthropic(staged(payload, { ...ends, ...people, people: cut(stop) }));
      const merged = mergeReportCalls(payload, await runReportCalls(client, calls, { deadlineAt: Date.now() + 60_000, now: Date.now, retryWindowMs: 60_000, onNotes: () => {} }));
      expect(merged.status).toBe("partial");
      expect(merged.content!.sections.map((x) => x.about)).toContain(calls[1].people[0]);
      codes.push(merged.content!.checks!.calls!.people);
    }
    expect(codes).toEqual(["invalid_output", "max_tokens"]);
  });

  it("개인별 호출 하나가 응답 전에 실패하면 그 호출의 사람만 빠지고 partial이다(나머지 일곱은 그대로)", async () => {
    const calls = buildRequests(payload);
    const { client } = fakeAnthropic(
      staged(payload, {
        intro: whole(JSON.stringify(reportJson({ sections: [block("nag_open")] }))),
        people: whole(JSON.stringify(reportJson({ ...blank, sections: calls[1].people.map((n) => person(n)) }))),
        people_2: { status: 400, error: { type: "invalid_request_error", message: "bad" } },
        people_3: whole(JSON.stringify(reportJson({ ...blank, sections: calls[3].people.map((n) => person(n)) }))),
        people_4: whole(JSON.stringify(reportJson({ ...blank, sections: calls[4].people.map((n) => person(n)) }))),
        people_5: whole(JSON.stringify(reportJson({ ...blank, sections: calls[5].people.map((n) => person(n)) }))),
        people_6: whole(JSON.stringify(reportJson({ ...blank, sections: [...calls[6].people.map((n) => person(n)), othersSection(names(order.others))] }))),
        outro: whole(JSON.stringify(reportJson({ ...blank, sections: [block("nag_last")] }))),
      }),
    );
    const results = await runReportCalls(client, calls, { deadlineAt: Date.now() + 60_000, now: Date.now, retryWindowMs: 60_000, onNotes: () => {} });
    const merged = mergeReportCalls(payload, results);
    expect(merged.status).toBe("partial");
    expect(merged.content?.checks?.calls).toEqual({ intro: "ok", people: "ok", people_2: "fatal", people_3: "ok", people_4: "ok", people_5: "ok", people_6: "ok", outro: "ok" });
    const abouts = merged.content!.sections.map((s) => s.about);
    for (const n of calls[2].people) expect(abouts).not.toContain(n);
    for (const n of [1, 3, 4, 5, 6].flatMap((k) => calls[k].people)) expect(abouts).toContain(n);
  });

  it("v3.15: about을 줄인 이름으로 쓴 사람 섹션도 그 사람으로 합치고 페르소나를 남긴다(방 섹션으로 바꾸지 않는다)", async () => {
    const calls = buildRequests(payload);
    const people = calls.filter((c) => isPeoplePart(c.part));
    const target = people[1].people[1];
    // 다른 멤버 이름에 들어 있지 않은 줄인 이름(앞 한 글자를 뗀다)
    const short = [...target].slice(1).join("");
    expect(payload.members.filter((n) => n.includes(short))).toEqual([target]);
    const replies: Partial<Record<CallPart, ReturnType<typeof whole>>> = {
      intro: whole(JSON.stringify(reportJson({ sections: [block("nag_open")] }))),
      outro: whole(JSON.stringify(reportJson({ ...blank, sections: [block("nag_last")] }))),
    };
    people.forEach((c, k) => {
      const sections: unknown[] = c.people.map((n) => (n === target ? { ...person(n), about: short } : person(n)));
      if (k === people.length - 1) sections.push(othersSection(names(order.others)));
      replies[c.part] = whole(JSON.stringify(reportJson({ ...blank, sections })));
    });
    const { client } = fakeAnthropic(staged(payload, replies));
    const results = await runReportCalls(client, calls, { deadlineAt: Date.now() + 60_000, now: Date.now, retryWindowMs: 60_000, onNotes: () => {} });
    const c = mergeReportCalls(payload, results).content!;
    expect(c.sections.map((s) => s.about)).toEqual(["group", ...names(order.persons), "group", "group"]);
    expect(c.sections.find((s) => s.about === target)?.persona?.title).toBe(`${target.slice(-2)} 반장`);
  });

  it("개인별 호출이 429(retry-after)를 받으면 그 호출만 기다렸다 한 번 다시 한다", async () => {
    const calls = buildRequests(payload);
    const { client, streams } = fakeAnthropic(
      staged(payload, {
        people_3: (attempt) =>
          attempt === 1
            ? { status: 429, error: { type: "rate_limit_error", message: "slow down" }, headers: { "retry-after-ms": "20" } }
            : whole(JSON.stringify(reportJson({ ...blank, sections: calls[3].people.map((n) => person(n)) }))),
      }),
    );
    const results = await runReportCalls(client, calls, { deadlineAt: Date.now() + 60_000, now: Date.now, retryWindowMs: 60_000, onNotes: () => {} });
    const partOf = partsOf(payload);
    expect(streams.filter((s) => partOf(s.body) === "people_3")).toHaveLength(2);
    expect(results.find((r) => r.call.part === "people_3")?.r?.kind).toBe("ok");
  });
});

describe("v3.16 대타 호출: 응답을 시작하고도 글이 늦으면(생각이 길어지면) 같은 호출을 하나 더 띄운다", () => {
  const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  /** message_start만 보내고 글 없이 열어 둔다(생각 폭주처럼). 끊길 때까지 끝나지 않는다 */
  const thinking = (): Reply => ({ steps: [messageStart()], open: true });
  /** message_start 뒤 ms만큼 생각하다 글을 다 쓰고 닫는다 */
  const late = (text: string, ms: number): Reply => ({
    steps: [messageStart(), () => sleep(ms), textStart, delta(text), blockStop, messageDelta("end_turn"), messageStop],
  });
  const calls = buildRequests(payload);
  const second = calls[2];
  const secondJson = () => JSON.stringify(reportJson({ ...blank, sections: second.people.map((n) => person(n)) }));
  const partOf = partsOf(payload);
  const run = (client: Parameters<typeof runReportCalls>[0], o: { deadlineMs?: number; hedgeAfterMs?: number; hedgeMinLeftMs?: number } = {}) =>
    runReportCalls(client, calls, {
      deadlineAt: Date.now() + (o.deadlineMs ?? 60_000),
      now: Date.now,
      retryWindowMs: 60_000,
      onNotes: () => {},
      hedgeAfterMs: o.hedgeAfterMs ?? 40,
      hedgeMinLeftMs: o.hedgeMinLeftMs ?? 0,
    });

  it("글이 hedgeAfterMs 안에 오지 않으면 대타를 띄우고, 먼저 ok로 끝난 대타를 쓴다. 진 쪽은 끊고 쓴 것(usage)만 더한다", async () => {
    const { client, streams } = fakeAnthropic(staged(payload, { [second.part]: (attempt: number) => (attempt === 1 ? thinking() : whole(secondJson())) }));
    const results = await run(client);
    expect(streams.filter((s) => partOf(s.body) === second.part)).toHaveLength(2);
    // 다른 호출은 글이 바로 와서 대타가 없다
    for (const c of calls.filter((c) => c !== second)) expect(streams.filter((s) => partOf(s.body) === c.part)).toHaveLength(1);
    const res = results.find((x) => x.call === second)!;
    expect(res.r?.kind).toBe("ok");
    expect(res.hedge?.won).toBe(true);
    expect(res.hedge?.loser.kind).toBe("partial");
    expect(results.filter((x) => x.hedge)).toHaveLength(1);
    const merged = mergeReportCalls(payload, results);
    expect(merged.status).toBe("done");
    expect(merged.content?.checks?.calls?.[second.part]).toBe("ok");
    for (const n of second.people) expect(merged.content!.sections.map((s) => s.about)).toContain(n);
    // 호출 여덟 + 끊긴 원래 호출 하나의 입력(원장에는 진 쪽도 남는다)
    expect(merged.usage?.input_tokens).toBe(900);
  });

  it("원래 호출이 대타보다 먼저 ok로 끝나면 원래 것을 쓰고 대타를 끊는다", async () => {
    const { client, streams } = fakeAnthropic(staged(payload, { [second.part]: (attempt: number) => (attempt === 1 ? late(secondJson(), 120) : thinking()) }));
    const results = await run(client, { hedgeAfterMs: 30 });
    expect(streams.filter((s) => partOf(s.body) === second.part)).toHaveLength(2);
    const res = results.find((x) => x.call === second)!;
    expect(res.r?.kind).toBe("ok");
    expect(res.hedge?.won).toBe(false);
    expect(res.hedge?.loser.kind).toBe("partial");
  });

  it("마감까지 hedgeMinLeftMs가 안 남았으면 대타를 띄우지 않는다(원래 호출은 마감에 끊긴다)", async () => {
    const { client, streams } = fakeAnthropic(staged(payload, { [second.part]: () => thinking() }));
    const results = await run(client, { deadlineMs: 300, hedgeAfterMs: 30, hedgeMinLeftMs: 10_000 });
    expect(streams.filter((s) => partOf(s.body) === second.part)).toHaveLength(1);
    const res = results.find((x) => x.call === second)!;
    expect(res.r?.kind).toBe("partial");
    expect(res.hedge).toBeUndefined();
  });

  it("대타가 실패하면 원래 호출을 기다려 그 결과를 쓴다(실패한 대타는 이기지 못한다)", async () => {
    const { client, streams } = fakeAnthropic(
      staged(payload, {
        [second.part]: (attempt: number) => (attempt === 1 ? thinking() : { status: 400, error: { type: "invalid_request_error", message: "bad" } }),
      }),
    );
    const results = await run(client, { deadlineMs: 400, hedgeAfterMs: 30 });
    expect(streams.filter((s) => partOf(s.body) === second.part)).toHaveLength(2);
    const res = results.find((x) => x.call === second)!;
    expect(res.r?.kind).toBe("partial");
    expect(res.hedge?.won).toBe(false);
    expect(res.hedge?.loser.kind).toBe("error");
  });

  it("hedgeAfterMs를 주지 않으면 대타가 없다(지금까지와 같다)", async () => {
    const { client, streams } = fakeAnthropic(staged(payload, { [second.part]: () => late(secondJson(), 80) }));
    const results = await runReportCalls(client, calls, { deadlineAt: Date.now() + 60_000, now: Date.now, retryWindowMs: 60_000, onNotes: () => {} });
    expect(streams.filter((s) => partOf(s.body) === second.part)).toHaveLength(1);
    expect(results.find((x) => x.call === second)?.r?.kind).toBe("ok");
  });
});
