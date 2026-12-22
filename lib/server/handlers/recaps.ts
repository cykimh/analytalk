// POST /api/recaps 본체(v4.3): AI 리포트 없이 연말결산만 저장한다. 초대 코드 → 통계 재검사 → 결산을 낼 수 있는지 → 저장.
// 본문은 이름·횟수·날짜뿐이다(lib/recap/only의 recapStats). 대화 내용은 받지 않고 Anthropic도 부르지 않아서, 전역 정지(423)·월 한도·원가와 상관없다.
// 저장한 뒤로는 리포트가 있는 대화와 같은 길을 쓴다: GET·DELETE /api/conversations/[id], /api/shares, 30일 보관
import "server-only";
import { MAX_RECAPS_PER_DAY } from "@/lib/config";
import { sha256Hex } from "@/lib/payload/hash";
import { validateRecapStats } from "@/lib/payload/validate";
import { buildRecap } from "@/lib/recap/build";
import { fail, type HandlerDeps, type HandlerResult, readJson } from "@/lib/server/route";
import { requireInvite } from "./invite";

export async function handleCreateRecap(req: Request, deps: HandlerDeps): Promise<HandlerResult> {
  const auth = await requireInvite(req, deps);
  if (!("inviteId" in auth)) return fail(401, "unauthorized");
  const body = await readJson(req);
  const checked = validateRecapStats(typeof body === "object" && body !== null ? (body as { stats?: unknown }).stats : undefined);
  if (!checked.ok) return { status: 400, body: { error: "bad_recap", reason: checked.error } };
  const { stats } = checked;
  if (!buildRecap(stats)) return fail(400, "no_recap");

  const days = Object.keys(stats.dailyCounts).sort();
  const names = Object.keys(stats.byPerson);
  const pair = names.length <= 2;
  const made = await deps.repo.createRecap({
    inviteId: auth.inviteId,
    concept: pair ? "couple" : "group",
    payloadSha256: await sha256Hex(JSON.stringify(stats)),
    meta: {
      // 말투는 고르지 않는다. 열이 비면 안 돼서 기본값을 넣을 뿐이고 결산 화면 어디에도 보이지 않는다
      tone: "fact",
      kind: pair ? "pair" : "group",
      period_start: days[0],
      period_end: days[days.length - 1],
      cutoff_at: `${days[0]}T00:00:00+09:00`,
      msg_total: stats.total,
      // 모델에게 보낸 메시지가 없다
      msg_sent: 0,
      display_names: names,
      stats,
    },
    maxPerDay: MAX_RECAPS_PER_DAY,
  });
  if (made.id === null) return { status: 429, body: { reason: made.outcome } };
  return { status: made.outcome === "created" ? 201 : 200, body: { id: made.id } };
}
