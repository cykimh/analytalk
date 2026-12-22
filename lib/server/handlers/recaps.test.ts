// v4.3 POST /api/recaps: AI 없이 연말결산만 저장하고 공유한다
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_RECAPS_PER_DAY, NO_REPORT, RECAP_ONLY_VERSION } from "@/lib/config";
import type { ChatMessage } from "@/lib/parse/parse";
import { recapStats } from "@/lib/recap/only";
import { harness, makePayload, request } from "@/test/generation";
import { handleDeleteConversation, handleGetConversation } from "./conversation";
import { handleCreateConversation } from "./conversations";
import { handleCreateRecap } from "./recaps";
import { handleRetry } from "./retry";
import { handleCreateShare, handleRevokeShare, loadSharedView } from "./shares";
import { handleStatus } from "./status";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** 2026년 10~12월에 people명이 주고받은 가짜 대화의 저장용 통계 */
function stats(people = ["민지", "철수", "영희"], count = 60) {
  const messages = Array.from({ length: count }, (_, i): ChatMessage => ({
    id: i,
    ts: Date.UTC(2026, 9 + (i % 3), 10, 11, i),
    sender: people[i % people.length],
    kind: "text",
    text: `말 ${i}`,
    line: i + 1,
  }));
  return recapStats(messages, [])!;
}

const post = (cookie: string | null, body: unknown) => request("POST", "/api/recaps", cookie, body);
const idOf = (r: { body: unknown }) => (r.body as { id: string }).id;
const tokenOf = (r: { body: unknown }) => (r.body as { url: string }).url.split("/s/")[1];

describe("POST /api/recaps", () => {
  it("201 {id}. Anthropic을 부르지 않고(키가 없어도 된다), 리포트 상태는 none이다", async () => {
    const h = await harness();
    const res = await handleCreateRecap(post(h.cookie, { stats: stats() }), { ...h.deps, client: null });
    expect(res.status).toBe(201);
    const row = (await h.repo.getConversation(idOf(res)))!;
    expect(row).toMatchObject({ concept: "group", kind: "group", msgTotal: 60, msgSent: 0, displayNames: ["민지", "철수", "영희"] });
    expect(row.report).toEqual({ status: NO_REPORT, content: null, progress: null, errorCode: null });
    expect([row.periodStart, row.periodEnd]).toEqual(["2026-10-10", "2026-12-10"]);
    expect([h.streams.length, h.counts.length, h.fetches.length]).toEqual([0, 0, 0]);
    const status = await handleStatus(request("GET", "/x", h.cookie), h.deps, row.id);
    expect(status.body).toEqual({ report: { status: NO_REPORT, progress: null, errorCode: null }, paused: false });
  });

  it("둘뿐이면 couple, 같은 결산을 다시 보내면 200과 같은 id", async () => {
    const h = await harness();
    const two = stats(["민지", "철수"]);
    const first = await handleCreateRecap(post(h.cookie, { stats: two }), h.deps);
    const again = await handleCreateRecap(post(h.cookie, { stats: two }), h.deps);
    expect([first.status, again.status, idOf(again)]).toEqual([201, 200, idOf(first)]);
    expect((await h.repo.getConversation(idOf(first)))!.concept).toBe("couple");
    // 다른 코드의 같은 결산은 따로다
    expect(idOf(await handleCreateRecap(post(h.otherCookie, { stats: two }), h.deps))).not.toBe(idOf(first));
  });

  it("쿠키가 없으면 401, 통계가 이상하면 400, 결산을 낼 수 없으면 400 no_recap. 저장하지 않는다", async () => {
    const h = await harness();
    const save = vi.spyOn(h.repo, "createRecap");
    expect((await handleCreateRecap(post(null, { stats: stats() }), h.deps)).status).toBe(401);
    for (const body of [undefined, {}, { stats: null }, { stats: { ...stats(), topWords: { 민지: [["비밀", 3]] } } }]) {
      expect(await handleCreateRecap(post(h.cookie, body), h.deps)).toMatchObject({ status: 400, body: { error: "bad_recap" } });
    }
    const few = stats();
    few.dailyCounts = { "2026-06-01": 60 };
    expect(await handleCreateRecap(post(h.cookie, { stats: few }), h.deps)).toEqual({ status: 400, body: { error: "no_recap" } });
    expect(save).not.toHaveBeenCalled();
  });

  it("월 한도를 쓰지 않고, AI가 멈춰 있어도 된다", async () => {
    const h = await harness({ monthlyLimit: 1 });
    for (const n of [60, 63, 66]) expect((await handleCreateRecap(post(h.cookie, { stats: stats(undefined, n) }), h.deps)).status).toBe(201);
    expect((await h.repo.listInvites()).map((i) => i.used)).toEqual([0, 0]);
    // 결산 셋을 만든 뒤에도 리포트 한 건은 그대로 만들 수 있다
    expect((await handleCreateConversation(request("POST", "/x", h.cookie, makePayload()), h.deps)).status).toBe(202);
    await h.settle();
    await h.repo.setPaused(new Date(Date.now() + 86_400_000));
    expect((await handleCreateRecap(post(h.cookie, { stats: stats(undefined, 69) }), h.deps)).status).toBe(201);
  });

  it(`코드마다 24시간에 ${MAX_RECAPS_PER_DAY}개까지. 다른 코드는 상관없고, 하루가 지나면 다시 된다`, async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-20T03:00:00Z") });
    const h = await harness();
    const make = (cookie: string, n: number) => handleCreateRecap(post(cookie, { stats: stats(undefined, 60 + n) }), h.deps);
    for (let i = 0; i < MAX_RECAPS_PER_DAY; i++) expect((await make(h.cookie, i)).status).toBe(201);
    expect(await make(h.cookie, 99)).toEqual({ status: 429, body: { reason: "recap_limit" } });
    // 이미 만든 것은 한도와 상관없이 돌려준다
    expect((await make(h.cookie, 0)).status).toBe(200);
    expect((await make(h.otherCookie, 99)).status).toBe(201);
    vi.setSystemTime(new Date("2026-12-21T03:00:01Z"));
    // 세션 쿠키는 만든 때부터 24시간이다
    vi.spyOn(h.deps, "now").mockReturnValue(Date.parse("2026-12-20T04:00:00Z"));
    expect((await make(h.cookie, 99)).status).toBe(201);
  });
});

describe("결산만 만든 대화의 공유·삭제", () => {
  async function made() {
    const h = await harness();
    return { h, id: idOf(await handleCreateRecap(post(h.cookie, { stats: stats() }), h.deps)) };
  }

  it("링크를 만들면 recapOnly로 읽히고, 폐기하면 사라진다. 다른 코드는 만들 수 없다", async () => {
    const { h, id } = await made();
    expect((await handleCreateShare(request("POST", "/x", h.otherCookie, { id }), h.deps)).status).toBe(404);
    const token = tokenOf(await handleCreateShare(request("POST", "/x", h.cookie, { id }), h.deps));
    expect(await loadSharedView(h.repo, token)).toMatchObject({ recapOnly: true, report: null, displayNames: ["민지", "철수", "영희"] });
    await handleRevokeShare(request("DELETE", "/x", h.cookie, { id }), h.deps);
    expect(await loadSharedView(h.repo, token)).toBeNull();
  });

  it("GET은 리포트 없이 통계를 주고, 다시 쓰기는 409, 삭제하면 없다", async () => {
    const { h, id } = await made();
    const got = await handleGetConversation(request("GET", "/x", h.cookie), h.deps, id);
    expect(got.body).toMatchObject({ shared: false, report: { status: NO_REPORT, content: null } });
    expect((await handleGetConversation(request("GET", "/x", h.otherCookie), h.deps, id)).status).toBe(404);
    expect((await handleRetry(request("POST", "/x", h.cookie, { id, payload: makePayload() }), h.deps)).status).toBe(409);
    expect(await h.repo.startReport(id)).toBe(false);
    expect((await handleDeleteConversation(request("DELETE", "/x", h.cookie), h.deps, id)).status).toBe(204);
    expect(await h.repo.getConversation(id)).toBeNull();
  });

  it("리포트가 있는 대화는 recapOnly가 아니다", async () => {
    const h = await harness();
    const id = idOf(await handleCreateConversation(request("POST", "/x", h.cookie, makePayload()), h.deps));
    await h.settle();
    const token = tokenOf(await handleCreateShare(request("POST", "/x", h.cookie, { id }), h.deps));
    expect((await loadSharedView(h.repo, token))!.recapOnly).toBe(false);
    expect(RECAP_ONLY_VERSION).toBe("recap-1");
  });
});
