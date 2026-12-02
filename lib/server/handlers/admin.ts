// 관리자(v3.5) API 본체와 /admin 화면이 읽는 loadAdminView.
// 관리자 = 초대 코드의 속성(invites.admin). 세션 판정은 requireInvite와 같은 길(sessionInvite: 서명·만료·폐기)이고, 관리자 판정은 그 코드의 admin && !revoked.
// - POST   /api/admin/invites       {label, monthlyLimit?, unlimited?} → {code, invites}. code(원문)는 이 응답에만 한 번 나가고 DB에는 해시만 둔다
// - DELETE /api/admin/invites/[id]  → {invites}. 지금 쓰는 관리자 코드는 409 self_revoke
// - PATCH  /api/admin/settings      {paused?, weeklyCapUsd?, monthlyBudgetUsd?, apiKeySlot?} → {settings}
//   v3.6 apiKeySlot(1·2): 새 리포트·다시 쓰기가 쓸 Anthropic 키 자리. 그 자리에 키(Vercel env)가 없으면 409 key_missing
// 화면에서 만드는 코드는 관리자가 아니다(본문의 admin 같은 키는 z.object가 버린다). 관리자 코드는 운영 DB에서 직접 켠다.
// 코드 원문·별칭은 로그에 남기지 않는다(이 파일은 console을 쓰지 않는다).
import "server-only";
import { z } from "zod";
import { type AdminInvite, type AdminSettings, type AdminView } from "@/lib/admin/view";
import { ADMIN_LABEL_MAX, ADMIN_MONTHLY_LIMIT_MAX, ADMIN_USD_MAX, DEFAULT_MONTHLY_LIMIT, MANUAL_PAUSE_UNTIL } from "@/lib/config";
import { hashCode, newInviteCode } from "@/lib/invite/code";
import { apiKeyReady } from "@/lib/server/apiKeys";
import type { AppRepo } from "@/lib/server/repo";
import { fail, type HandlerDeps, type HandlerResult, readJson } from "@/lib/server/route";
import { NO_STORE } from "./conversation";
import { sessionInvite } from "./invite";

type AuthDeps = Pick<HandlerDeps, "repo" | "secrets" | "now">;

/** 관리자 세션이면 그 코드 id. 세션이 없거나 틀렸거나 폐기됐으면 401, 관리자 코드가 아니면 403 */
export async function requireAdmin(req: Request, deps: AuthDeps): Promise<{ inviteId: string } | { status: 401 | 403 }> {
  const invite = await sessionInvite(req, deps);
  if (!invite) return { status: 401 };
  if (!invite.admin) return { status: 403 };
  return { inviteId: invite.id };
}

/**
 * 브라우저가 다른 출처에서 보낸 요청이면 true(Sec-Fetch-Site가 same-origin이 아니다). 헤더를 보내지 않는 클라이언트(테스트·curl)는 통과한다.
 * 세션 쿠키가 SameSite=Lax라 다른 사이트의 POST에는 쿠키가 실리지 않지만, 같은 사이트의 다른 서브도메인(same-site)까지 막으려고 한 겹 더 둔다
 */
function crossOrigin(req: Request): boolean {
  const site = req.headers.get("sec-fetch-site");
  return site !== null && site !== "same-origin";
}

/** 바꾸는 요청의 앞단: 출처 → 관리자 세션. 통과하면 inviteId */
async function guard(req: Request, deps: AuthDeps): Promise<{ inviteId: string } | HandlerResult> {
  if (crossOrigin(req)) return fail(403, "bad_origin");
  const auth = await requireAdmin(req, deps);
  if ("status" in auth) return fail(auth.status, auth.status === 401 ? "unauthorized" : "forbidden");
  return auth;
}

const createSchema = z.object({
  label: z.string().trim().min(1).max(ADMIN_LABEL_MAX),
  monthlyLimit: z.number().int().min(1).max(ADMIN_MONTHLY_LIMIT_MAX).default(DEFAULT_MONTHLY_LIMIT),
  unlimited: z.boolean().default(false),
});

/** 달러 설정값: 0 이상 ADMIN_USD_MAX 이하, 센트로 반올림 */
const usd = z
  .number()
  .min(0)
  .max(ADMIN_USD_MAX)
  .transform((v) => Math.round(v * 100) / 100);

const settingsSchema = z
  .object({
    paused: z.boolean().optional(),
    weeklyCapUsd: usd.optional(),
    monthlyBudgetUsd: usd.optional(),
    apiKeySlot: z.union([z.literal(1), z.literal(2)]).optional(),
  })
  .refine((b) => b.paused !== undefined || b.weeklyCapUsd !== undefined || b.monthlyBudgetUsd !== undefined || b.apiKeySlot !== undefined);

async function invitesView(repo: AppRepo, selfId: string): Promise<AdminInvite[]> {
  return (await repo.listInvites()).map((row) => ({ ...row, self: row.id === selfId }));
}

async function settingsView(repo: AppRepo, now: number): Promise<AdminSettings> {
  const [o, apiKeySlot] = await Promise.all([repo.getOverview(), repo.getApiKeySlot()]);
  const until = o.pausedUntil === null ? null : Date.parse(o.pausedUntil);
  const paused = until !== null && until > now;
  return { ...o, paused, manualPause: paused && until >= Date.parse(MANUAL_PAUSE_UNTIL), apiKeySlot, apiKeyReady: apiKeyReady() };
}

/** /admin 화면의 처음 데이터. selfId는 지금 관리자 코드 */
export async function loadAdminView(repo: AppRepo, selfId: string, now: number): Promise<AdminView> {
  const [invites, settings] = await Promise.all([invitesView(repo, selfId), settingsView(repo, now)]);
  return { invites, settings };
}

/** 초대 코드를 만든다. scripts/invite.ts add와 같은 규칙(newInviteCode → 해시만 저장) */
export async function handleCreateInvite(req: Request, deps: HandlerDeps): Promise<HandlerResult> {
  const auth = await guard(req, deps);
  if (!("inviteId" in auth)) return auth;
  const body = createSchema.safeParse(await readJson(req));
  if (!body.success) return fail(400, "bad_request");

  const code = newInviteCode();
  await deps.repo.createInvite({ codeHash: hashCode(code), ...body.data });
  return { status: 200, body: { code, invites: await invitesView(deps.repo, auth.inviteId) }, headers: NO_STORE };
}

/** 초대 코드를 폐기한다. 그 코드의 세션은 다음 요청부터 401이 된다(requireInvite가 매번 폐기를 본다) */
export async function handleRevokeInvite(req: Request, deps: HandlerDeps, id: string): Promise<HandlerResult> {
  const auth = await guard(req, deps);
  if (!("inviteId" in auth)) return auth;
  // uuid는 대소문자를 가리지 않는다(DB가 대문자 id도 같은 행으로 읽는다)
  if (id.toLowerCase() === auth.inviteId.toLowerCase()) return fail(409, "self_revoke");
  if (!(await deps.repo.revokeInvite(id))) return fail(404, "not_found");
  return { status: 200, body: { invites: await invitesView(deps.repo, auth.inviteId) }, headers: NO_STORE };
}

/**
 * 폐기한 초대 코드를 목록에서 지운다(v3.6, 2026-12-02 사용자). 폐기 전이면 409 not_revoked(지금 쓰는 코드는 폐기할 수 없어 지울 수도 없다).
 * 그 코드로 만든 대화·claim 원장은 invite_id만 비우고 남는다(repo.deleteInvite)
 */
export async function handleDeleteInvite(req: Request, deps: HandlerDeps, id: string): Promise<HandlerResult> {
  const auth = await guard(req, deps);
  if (!("inviteId" in auth)) return auth;
  const r = await deps.repo.deleteInvite(id);
  if (r === "not_found") return fail(404, "invite_gone");
  if (r === "not_revoked") return fail(409, "not_revoked");
  return { status: 200, body: { invites: await invitesView(deps.repo, auth.inviteId) }, headers: NO_STORE };
}

/** 전체 정지([지금 멈추기]는 MANUAL_PAUSE_UNTIL까지, [다시 열기]는 null)와 주간 상한·월 예산 */
export async function handleUpdateSettings(req: Request, deps: HandlerDeps): Promise<HandlerResult> {
  const auth = await guard(req, deps);
  if (!("inviteId" in auth)) return auth;
  const body = settingsSchema.safeParse(await readJson(req));
  if (!body.success) return fail(400, "bad_request");

  const { paused, weeklyCapUsd, monthlyBudgetUsd, apiKeySlot } = body.data;
  // 키가 없는 자리로는 바꾸지 않는다(바꾸면 새 리포트가 모두 503이 된다). 다른 값도 쓰지 않고 먼저 돌려보낸다
  if (apiKeySlot !== undefined && !apiKeyReady()[apiKeySlot]) return fail(409, "key_missing");
  if (apiKeySlot !== undefined) await deps.repo.setApiKeySlot(apiKeySlot);
  if (paused !== undefined) await deps.repo.setPaused(paused ? new Date(MANUAL_PAUSE_UNTIL) : null);
  if (weeklyCapUsd !== undefined || monthlyBudgetUsd !== undefined) await deps.repo.updateSettings({ weeklyCapUsd, monthlyBudgetUsd });
  return { status: 200, body: { settings: await settingsView(deps.repo, deps.now()) }, headers: NO_STORE };
}
