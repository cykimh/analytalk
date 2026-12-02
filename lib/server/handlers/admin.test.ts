import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_MONTHLY_LIMIT, MANUAL_PAUSE_UNTIL, SESSION_COOKIE } from "@/lib/config";
import nextConfig from "@/next.config";
import { hashCode } from "@/lib/invite/code";
import { signSession } from "@/lib/invite/session";
import { memoryRepo } from "@/lib/server/repo";
import type { HandlerDeps, HandlerResult } from "@/lib/server/route";
import { handleCreateInvite, handleDeleteInvite, handleRevokeInvite, handleUpdateSettings, loadAdminView, requireAdmin } from "./admin";

const SECRET = "test-session-secret-0123456789abcdef";
const ADMIN = "BOSS234567";
const GONE_ADMIN = "OLDB234567";
const USER = "USER234567";
const OTHER = "OTHR234567";

async function setup() {
  const now = Date.now();
  const repo = memoryRepo({
    invites: [
      { code: ADMIN, monthlyLimit: 3, admin: true, label: "운영자" },
      { code: GONE_ADMIN, monthlyLimit: 3, admin: true, revoked: true },
      { code: USER, monthlyLimit: 3, label: "친구" },
      { code: OTHER, monthlyLimit: 3, label: "다른 친구" },
    ],
  });
  const deps: HandlerDeps = {
    repo,
    client: null,
    schedule: () => {},
    deadlineAt: () => Number.POSITIVE_INFINITY,
    now: () => now,
    fetch: async () => {
      throw new Error("[test] fetch");
    },
    secrets: { session: SECRET },
    production: true,
  };
  const idOf = async (code: string) => (await repo.findInvite(hashCode(code)))!.id;
  const cookieOf = async (code: string) => `${SESSION_COOKIE}=${signSession(await idOf(code), now + 60_000, SECRET)}`;
  return {
    repo,
    deps,
    now,
    idOf,
    admin: await cookieOf(ADMIN),
    goneAdmin: await cookieOf(GONE_ADMIN),
    user: await cookieOf(USER),
  };
}

const call = (method: string, path: string, cookie: string | null, body?: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://analytalk.example.com${path}`, {
    method,
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });

const create = (cookie: string | null, body: unknown, headers?: Record<string, string>) =>
  call("POST", "/api/admin/invites", cookie, body, headers);
const revoke = (cookie: string | null, headers?: Record<string, string>) => call("DELETE", "/api/admin/invites/x", cookie, undefined, headers);
const purge = (cookie: string | null, headers?: Record<string, string>) => call("DELETE", "/api/admin/invites/x/purge", cookie, undefined, headers);
const patch = (cookie: string | null, body: unknown, headers?: Record<string, string>) =>
  call("PATCH", "/api/admin/settings", cookie, body, headers);

const errorOf = (r: HandlerResult) => [r.status, (r.body as { error?: string }).error];

describe("requireAdmin", () => {
  it("관리자 코드 세션만 통과한다. 일반 코드는 403, 쿠키 없음·폐기된 관리자 코드는 401", async () => {
    const s = await setup();
    const withCookie = (cookie: string | null) => new Request("https://analytalk.example.com/admin", { headers: cookie ? { cookie } : {} });
    expect(await requireAdmin(withCookie(s.admin), s.deps)).toEqual({ inviteId: await s.idOf(ADMIN) });
    expect(await requireAdmin(withCookie(s.user), s.deps)).toEqual({ status: 403 });
    expect(await requireAdmin(withCookie(s.goneAdmin), s.deps)).toEqual({ status: 401 });
    expect(await requireAdmin(withCookie(null), s.deps)).toEqual({ status: 401 });
  });
});

describe("POST /api/admin/invites", () => {
  it("코드 원문은 응답에 한 번만, 저장소에는 해시만. 새 코드는 관리자가 아니고 목록 맨 위에 온다", async () => {
    const s = await setup();
    const res = await handleCreateInvite(create(s.admin, { label: "  새 친구  ", monthlyLimit: 5, unlimited: false }), s.deps);
    expect(res.status).toBe(200);
    expect(res.headers).toEqual({ "cache-control": "no-store" });
    const { code, invites } = res.body as { code: string; invites: { id: string; label: string; monthlyLimit: number; admin: boolean; self: boolean }[] };
    expect(code).toMatch(/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}$/);
    const found = await s.repo.findInvite(hashCode(code));
    expect(found).toEqual({ id: expect.any(String), revoked: false });
    expect(await s.repo.getInvite(found!.id)).toMatchObject({ admin: false, monthlyLimit: 5 });
    expect(invites[0]).toMatchObject({ id: found!.id, label: "새 친구", monthlyLimit: 5, unlimited: false, admin: false, self: false, used: 0 });
    // 목록에는 코드 원문·해시가 없다
    expect(JSON.stringify(invites)).not.toContain(code);
    expect(JSON.stringify(invites)).not.toContain(hashCode(code));
    expect(invites.filter((i) => i.self).map((i) => i.id)).toEqual([await s.idOf(ADMIN)]);
  });

  it("월 한도를 빼면 기본값, unlimited를 켤 수 있다. 본문의 admin은 버린다", async () => {
    const s = await setup();
    const res = await handleCreateInvite(create(s.admin, { label: "시험", unlimited: true, admin: true }), s.deps);
    const { code } = res.body as { code: string };
    const id = (await s.repo.findInvite(hashCode(code)))!.id;
    expect((await s.repo.listInvites()).find((i) => i.id === id)).toMatchObject({ monthlyLimit: DEFAULT_MONTHLY_LIMIT, unlimited: true, admin: false });
  });

  it.each([
    ["JSON 아님", "not json"],
    ["빈 본문", {}],
    ["빈 별칭", { label: "   " }],
    ["별칭 41자", { label: "가".repeat(41) }],
    ["한도 0", { label: "a", monthlyLimit: 0 }],
    ["한도 소수", { label: "a", monthlyLimit: 1.5 }],
    ["한도 1001", { label: "a", monthlyLimit: 1001 }],
    ["한도 문자열", { label: "a", monthlyLimit: "3" }],
    ["unlimited 문자열", { label: "a", unlimited: "yes" }],
  ])("%s: 400, 만들지 않는다", async (_label, body) => {
    const s = await setup();
    const before = (await s.repo.listInvites()).length;
    expect(errorOf(await handleCreateInvite(create(s.admin, body), s.deps))).toEqual([400, "bad_request"]);
    expect(await s.repo.listInvites()).toHaveLength(before);
  });

  it("별칭 40자는 받는다", async () => {
    const s = await setup();
    expect((await handleCreateInvite(create(s.admin, { label: "가".repeat(40) }), s.deps)).status).toBe(200);
  });

  it("일반 코드 403, 쿠키 없음·폐기된 관리자 401, 다른 출처 403. 모두 만들지 않는다", async () => {
    const s = await setup();
    const body = { label: "몰래" };
    expect(errorOf(await handleCreateInvite(create(s.user, body), s.deps))).toEqual([403, "forbidden"]);
    expect(errorOf(await handleCreateInvite(create(null, body), s.deps))).toEqual([401, "unauthorized"]);
    expect(errorOf(await handleCreateInvite(create(s.goneAdmin, body), s.deps))).toEqual([401, "unauthorized"]);
    expect(errorOf(await handleCreateInvite(create(s.admin, body, { "sec-fetch-site": "same-site" }), s.deps))).toEqual([403, "bad_origin"]);
    expect(errorOf(await handleCreateInvite(create(s.admin, body, { "sec-fetch-site": "cross-site" }), s.deps))).toEqual([403, "bad_origin"]);
    expect((await s.repo.listInvites()).some((i) => i.label === "몰래")).toBe(false);
    // 같은 출처에서 보낸 브라우저 요청은 받는다
    expect((await handleCreateInvite(create(s.admin, body, { "sec-fetch-site": "same-origin" }), s.deps)).status).toBe(200);
  });
});

describe("DELETE /api/admin/invites/[id]", () => {
  it("다른 코드를 폐기하면 목록에 폐기 시각이 생기고 그 코드의 세션이 끊긴다. 두 번째는 404", async () => {
    const s = await setup();
    const userId = await s.idOf(USER);
    const res = await handleRevokeInvite(revoke(s.admin), s.deps, userId);
    expect(res.status).toBe(200);
    expect(res.headers).toEqual({ "cache-control": "no-store" });
    const { invites } = res.body as { invites: { id: string; revokedAt: string | null }[] };
    expect(invites.find((i) => i.id === userId)!.revokedAt).not.toBeNull();
    expect(await requireAdmin(new Request("https://analytalk.example.com/", { headers: { cookie: s.user } }), s.deps)).toEqual({ status: 401 });
    expect(errorOf(await handleRevokeInvite(revoke(s.admin), s.deps, userId))).toEqual([404, "not_found"]);
    expect(errorOf(await handleRevokeInvite(revoke(s.admin), s.deps, "0b6c3f1e-2a4d-4c5b-9e8f-7a6b5c4d3e2f"))).toEqual([404, "not_found"]);
  });

  it("지금 쓰는 관리자 코드는 409이고 폐기되지 않는다", async () => {
    const s = await setup();
    const adminId = await s.idOf(ADMIN);
    expect(errorOf(await handleRevokeInvite(revoke(s.admin), s.deps, adminId))).toEqual([409, "self_revoke"]);
    expect(errorOf(await handleRevokeInvite(revoke(s.admin), s.deps, adminId.toUpperCase()))).toEqual([409, "self_revoke"]);
    expect(await s.repo.getInvite(adminId)).toMatchObject({ revoked: false, admin: true });
  });

  it("일반 코드는 403(다른 코드도 자기 코드도 폐기하지 못한다), 다른 출처 403", async () => {
    const s = await setup();
    const otherId = await s.idOf(OTHER);
    expect(errorOf(await handleRevokeInvite(revoke(s.user), s.deps, otherId))).toEqual([403, "forbidden"]);
    expect(errorOf(await handleRevokeInvite(revoke(s.user), s.deps, await s.idOf(USER)))).toEqual([403, "forbidden"]);
    expect(errorOf(await handleRevokeInvite(revoke(s.admin, { "sec-fetch-site": "cross-site" }), s.deps, otherId))).toEqual([403, "bad_origin"]);
    expect(await s.repo.getInvite(otherId)).toMatchObject({ revoked: false });
  });
});

describe("DELETE /api/admin/invites/[id]/purge (v3.6)", () => {
  it("폐기한 코드만 목록에서 지운다. 폐기 전이면 409, 지운 뒤·없는 id는 404", async () => {
    const s = await setup();
    const userId = await s.idOf(USER);
    expect(errorOf(await handleDeleteInvite(purge(s.admin), s.deps, userId))).toEqual([409, "not_revoked"]);
    expect(errorOf(await handleDeleteInvite(purge(s.admin), s.deps, await s.idOf(ADMIN)))).toEqual([409, "not_revoked"]);
    await handleRevokeInvite(revoke(s.admin), s.deps, userId);
    const res = await handleDeleteInvite(purge(s.admin), s.deps, userId);
    expect(res.status).toBe(200);
    expect(res.headers).toEqual({ "cache-control": "no-store" });
    const { invites } = res.body as { invites: { id: string }[] };
    expect(invites.some((i) => i.id === userId)).toBe(false);
    expect(invites.length).toBe(3);
    expect(errorOf(await handleDeleteInvite(purge(s.admin), s.deps, userId))).toEqual([404, "invite_gone"]);
    expect(errorOf(await handleDeleteInvite(purge(s.admin), s.deps, "0b6c3f1e-2a4d-4c5b-9e8f-7a6b5c4d3e2f"))).toEqual([404, "invite_gone"]);
  });

  it("일반 코드는 403, 다른 출처 403. 지우지 않는다", async () => {
    const s = await setup();
    const goneId = await s.idOf(GONE_ADMIN);
    expect(errorOf(await handleDeleteInvite(purge(s.user), s.deps, goneId))).toEqual([403, "forbidden"]);
    expect(errorOf(await handleDeleteInvite(purge(s.admin, { "sec-fetch-site": "cross-site" }), s.deps, goneId))).toEqual([403, "bad_origin"]);
    expect(errorOf(await handleDeleteInvite(purge(null), s.deps, goneId))).toEqual([401, "unauthorized"]);
    expect(await s.repo.getInvite(goneId)).toMatchObject({ revoked: true });
  });
});

describe("PATCH /api/admin/settings", () => {
  it("[지금 멈추기]는 MANUAL_PAUSE_UNTIL까지 정지(claim은 paused), [다시 열기]는 null", async () => {
    const s = await setup();
    const res = await handleUpdateSettings(patch(s.admin, { paused: true }), s.deps);
    expect(res.status).toBe(200);
    expect(res.headers).toEqual({ "cache-control": "no-store" });
    expect((res.body as { settings: object }).settings).toMatchObject({ pausedUntil: MANUAL_PAUSE_UNTIL, paused: true, manualPause: true });
    const claim = () =>
      s.repo.claim({
        inviteId: "",
        concept: "group",
        payloadSha256: "x",
        meta: {},
        estCost: 1,
      });
    expect((await claim()).outcome).toBe("paused");

    const open = await handleUpdateSettings(patch(s.admin, { paused: false }), s.deps);
    expect((open.body as { settings: object }).settings).toMatchObject({ pausedUntil: null, paused: false, manualPause: false });
    expect(await s.repo.getPausedUntil()).toBeNull();
  });

  it("자동 정지(한도 오류)는 paused지만 manualPause가 아니다. 지난 정지는 paused가 아니다", async () => {
    const s = await setup();
    await s.repo.setPaused(new Date(s.now + 3_600_000));
    expect((await loadAdminView(s.repo, "", s.now)).settings).toMatchObject({ paused: true, manualPause: false });
    await s.repo.setPaused(new Date(s.now - 1));
    expect((await loadAdminView(s.repo, "", s.now)).settings).toMatchObject({ paused: false, manualPause: false });
  });

  it("주간 상한·월 예산을 센트로 반올림해 쓴다. 안 준 값은 그대로", async () => {
    const s = await setup();
    const res = await handleUpdateSettings(patch(s.admin, { weeklyCapUsd: 30.125 }), s.deps);
    expect((res.body as { settings: object }).settings).toMatchObject({ weeklyCapUsd: 30.13, monthlyBudgetUsd: 90, paused: false });
    await handleUpdateSettings(patch(s.admin, { monthlyBudgetUsd: 0 }), s.deps);
    expect(await s.repo.getOverview()).toMatchObject({ weeklyCapUsd: 30.13, monthlyBudgetUsd: 0 });
  });

  it.each([
    ["빈 본문", {}],
    ["JSON 아님", "nope"],
    ["음수", { weeklyCapUsd: -1 }],
    ["상한 초과", { monthlyBudgetUsd: 1000.01 }],
    ["문자열", { weeklyCapUsd: "30" }],
    ["paused 문자열", { paused: "true" }],
  ])("%s: 400, 바꾸지 않는다", async (_label, body) => {
    const s = await setup();
    expect(errorOf(await handleUpdateSettings(patch(s.admin, body), s.deps))).toEqual([400, "bad_request"]);
    expect(await s.repo.getOverview()).toMatchObject({ weeklyCapUsd: 22.5, monthlyBudgetUsd: 90, pausedUntil: null });
  });

  describe("v3.6 API 키 자리", () => {
    afterEach(() => vi.unstubAllEnvs());

    it("화면 데이터는 지금 자리(기본 1)와 자리마다 키가 있는지만 준다(키 값은 없다)", async () => {
      vi.stubEnv("ANTHROPIC_API_KEY", "test-key-one");
      vi.stubEnv("ANTHROPIC_API_KEY_2", "");
      const s = await setup();
      const view = await loadAdminView(s.repo, "", s.now);
      expect(view.settings).toMatchObject({ apiKeySlot: 1, apiKeyReady: { 1: true, 2: false } });
      expect(JSON.stringify(view)).not.toContain("test-key");
    });

    it("키가 있는 자리로 바꾼다. 다시 1로 돌릴 수 있다", async () => {
      vi.stubEnv("ANTHROPIC_API_KEY", "test-key-one");
      vi.stubEnv("ANTHROPIC_API_KEY_2", "test-key-two");
      const s = await setup();
      const res = await handleUpdateSettings(patch(s.admin, { apiKeySlot: 2 }), s.deps);
      expect(res.status).toBe(200);
      expect((res.body as { settings: object }).settings).toMatchObject({ apiKeySlot: 2, apiKeyReady: { 1: true, 2: true } });
      expect(JSON.stringify(res.body)).not.toContain("test-key");
      expect(await s.repo.getApiKeySlot()).toBe(2);
      await handleUpdateSettings(patch(s.admin, { apiKeySlot: 1 }), s.deps);
      expect(await s.repo.getApiKeySlot()).toBe(1);
    });

    it("키가 없는 자리로는 409 key_missing이고, 함께 보낸 다른 값도 바꾸지 않는다", async () => {
      vi.stubEnv("ANTHROPIC_API_KEY", "test-key-one");
      vi.stubEnv("ANTHROPIC_API_KEY_2", "");
      const s = await setup();
      expect(errorOf(await handleUpdateSettings(patch(s.admin, { apiKeySlot: 2, weeklyCapUsd: 5 }), s.deps))).toEqual([409, "key_missing"]);
      expect(await s.repo.getApiKeySlot()).toBe(1);
      expect(await s.repo.getOverview()).toMatchObject({ weeklyCapUsd: 22.5 });
    });

    it.each([[3], [0], ["2"], [null]])("apiKeySlot %j: 400", async (apiKeySlot) => {
      const s = await setup();
      expect(errorOf(await handleUpdateSettings(patch(s.admin, { apiKeySlot }), s.deps))).toEqual([400, "bad_request"]);
      expect(await s.repo.getApiKeySlot()).toBe(1);
    });

    it("일반 코드는 403으로 바꾸지 못한다", async () => {
      vi.stubEnv("ANTHROPIC_API_KEY_2", "test-key-two");
      const s = await setup();
      expect(errorOf(await handleUpdateSettings(patch(s.user, { apiKeySlot: 2 }), s.deps))).toEqual([403, "forbidden"]);
      expect(await s.repo.getApiKeySlot()).toBe(1);
    });
  });

  it("일반 코드 403, 쿠키 없음 401, 다른 출처 403. 모두 바꾸지 않는다", async () => {
    const s = await setup();
    expect(errorOf(await handleUpdateSettings(patch(s.user, { paused: true }), s.deps))).toEqual([403, "forbidden"]);
    expect(errorOf(await handleUpdateSettings(patch(null, { paused: true }), s.deps))).toEqual([401, "unauthorized"]);
    expect(errorOf(await handleUpdateSettings(patch(s.admin, { paused: true }, { "sec-fetch-site": "cross-site" }), s.deps))).toEqual([
      403,
      "bad_origin",
    ]);
    expect(await s.repo.getPausedUntil()).toBeNull();
  });
});

describe("loadAdminView", () => {
  it("코드 목록(self 표시)과 설정·현황을 한 번에 읽는다", async () => {
    const s = await setup();
    const adminId = await s.idOf(ADMIN);
    const view = await loadAdminView(s.repo, adminId, s.now);
    expect(view.invites).toHaveLength(4);
    expect(view.invites.find((i) => i.self)).toMatchObject({ id: adminId, label: "운영자", admin: true });
    expect(view.invites.filter((i) => i.admin)).toHaveLength(2);
    expect(view.settings).toMatchObject({ weeklyCapUsd: 22.5, monthlyBudgetUsd: 90, cycleAnchorDay: 1, paused: false, cycleCostUsd: 0, weekCostUsd: 0 });
    expect(view.settings.cycleStart).toMatch(/^\d{4}-\d{2}-01$/);
  });
});

describe("next.config /admin 헤더", () => {
  it("관리자 화면은 검색에 남기지 않는다(noindex, nofollow)", async () => {
    const rules = await nextConfig.headers!();
    const rule = rules.find((r) => r.source === "/admin/:path*");
    expect(Object.fromEntries(rule!.headers.map((x) => [x.key, x.value]))).toEqual({ "X-Robots-Tag": "noindex, nofollow" });
  });
});
