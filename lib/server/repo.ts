// 앱 저장소. Supabase(analytalk 스키마, secret 키)가 기본이고, E2E·키 없는 개발·테스트는 memoryRepo를 쓴다.
// memoryRepo는 sideinfra/supabase/migrations/20261123063000_analytalk_core.sql + 20261126090000_analytalk_v2.sql의 함수 규칙을 그대로 재현한다.
// 규칙을 바꾸면 SQL·pgTAP과 이 파일·repo.test.ts를 함께 고친다.
// v2: 대화당 리포트 한 편. DB는 episodes 표의 n = 1 한 행에 두고(SQL 함수의 p_n은 늘 REPORT_N), 남은 v1 대화의 2~4편 행은 읽지 않는다.
// v4.3 결산만(lib/recap/only): 리포트 행 없이 대화 1행만 둔다(createRecap). SQL 함수를 거치지 않아 claim 원장·원가·진행 중 셈에 들지 않는다.
// v3.5 관리자(20261201120000_analytalk_admin.sql): invites.admin, 관리자 화면의 admin_invites()·admin_overview()도 재현한다.
import "server-only";
import { randomUUID } from "node:crypto";
import type { ApiKeySlot } from "@/lib/admin/view";
import {
  CYCLE_ANCHOR_DAY,
  E2E_ADMIN_CODE,
  E2E_INVITE_CODE,
  isE2E,
  MONTHLY_BUDGET_USD,
  NO_REPORT,
  RECAP_ONLY_VERSION,
  RETENTION_DAYS,
  WEEKLY_CAP_USD,
} from "@/lib/config";
import { hashCode } from "@/lib/invite/code";
import { TONE_KEYS, type Tone } from "@/lib/llm/concepts";
import type { Usage } from "@/lib/llm/cost";
import type { StoredReport } from "@/lib/llm/schema";
import type { ChatStats } from "@/lib/stats/compute";
import { type PrivilegedDb, privilegedDb } from "./privileged";

/** episodes 표에서 리포트가 든 행 번호 */
const REPORT_N = 1;

/** 리포트(episodes n = 1 행) 중 앱이 읽는 열 */
export interface ReportRow {
  /** episodes.status. 결산만 만든 대화(v4.3)는 리포트 행이 없어 NO_REPORT("none")다 */
  status: string;
  content: StoredReport | null;
  progress: unknown;
  errorCode: string | null;
}

export interface ConversationRow {
  id: string;
  /** 만든 초대 코드. 그 코드를 지우면 null(v3.6, on delete set null): 소유자가 없어 공유 링크로만 보이다가 보관 기간에 지워진다 */
  inviteId: string | null;
  concept: "group" | "couple";
  tone: Tone;
  kind: "pair" | "group" | "work";
  periodStart: string;
  periodEnd: string;
  cutoffAt: string;
  msgTotal: number;
  msgSent: number;
  displayNames: string[];
  stats: ChatStats;
  payloadSha256: string;
  shareTokenHash: string | null;
  expiresAt: string;
  report: ReportRow;
}

/** 관리자 화면의 초대 코드 한 줄. 코드 원문·해시는 없다 */
export interface InviteListRow {
  id: string;
  /** 운영자만 알아보는 별칭(실명이 아니다) */
  label: string;
  monthlyLimit: number;
  unlimited: boolean;
  admin: boolean;
  createdAt: string | null;
  revokedAt: string | null;
  /** 이번 주기 claim 원장 중 한도에 세는 행 수(claim_conversation 4번 invite_limit과 같은 셈법: 지운 대화 포함, excluded 빼고) */
  used: number;
}

/** 운영 설정(settings id = 1)과 원가 현황. 설정값은 DB처럼 null일 수 있다 */
export interface ServiceOverview {
  pausedUntil: string | null;
  weeklyCapUsd: number | null;
  monthlyBudgetUsd: number | null;
  cycleAnchorDay: number | null;
  /** 지금 크레딧 주기의 시작일(서울 날짜 YYYY-MM-DD). 기준일이 없으면 null */
  cycleStart: string | null;
  /** 이번 주기 원가 합(claim의 하루 건수 판정과 같다: source 무관) */
  cycleCostUsd: number;
  /** 최근 7일 원가 합(주간 상한 판정과 같다) */
  weekCostUsd: number;
}

export type ClaimOutcome = "created" | "duplicate" | "paused" | "revoked" | "invite_limit" | "global_limit" | "daily_limit";
/** retry_episode 결과. started면 리포트가 running이 됐다 */
export type RetryOutcome = "started" | "paused" | "not_startable" | "retry_limit" | "global_limit";
/** claim_conversation 결과. SQL과 같이 created·duplicate가 아니면 id가 null이다 */
export type ClaimResult =
  | { id: string; outcome: "created" | "duplicate" }
  | { id: null; outcome: Exclude<ClaimOutcome, "created" | "duplicate"> };

/** createRecap 결과. 같은 결산이 이미 있으면 그 id */
export type RecapResult = { id: string; outcome: "created" | "duplicate" } | { id: null; outcome: "recap_limit" };

export interface AppRepo {
  ping(): Promise<boolean>;
  findInvite(codeHash: string): Promise<{ id: string; revoked: boolean } | null>;
  /** admin: 관리자 코드(v3.5). 관리자 판정은 admin && !revoked */
  getInvite(id: string): Promise<{ id: string; revoked: boolean; monthlyLimit: number; admin: boolean } | null>;
  findDuplicate(a: { inviteId: string; payloadSha256: string; concept: string; tone: string; promptVersion: string }): Promise<string | null>;
  /**
   * meta 키는 conversations 열 이름: prompt_version, tone, kind, period_start, period_end, cutoff_at, msg_total, msg_sent, display_names, stats.
   * tone은 채우지 않는다(빠지거나 TONE_KEYS 7개 밖이면 던진다)
   */
  claim(a: { inviteId: string; concept: string; payloadSha256: string; meta: Record<string, unknown>; estCost: number }): Promise<ClaimResult>;
  /**
   * v4.3 AI 없이 결산만 저장한다: 대화 1행만 만들고 리포트 행·claim 원장은 만들지 않는다(월 한도·원가와 상관없다).
   * meta는 claim과 같은 키이고 prompt_version은 RECAP_ONLY_VERSION이다. 그 코드로 24시간 안에 만들어 남아 있는 결산이 maxPerDay개면 recap_limit
   */
  createRecap(a: { inviteId: string; concept: string; payloadSha256: string; meta: Record<string, unknown>; maxPerDay: number }): Promise<RecapResult>;
  /** 만료됐거나, 리포트 행(n = 1)이 없는데 결산만 만든 대화도 아니면 null */
  getConversation(id: string): Promise<ConversationRow | null>;
  /** queued·failed·partial 리포트를 running으로 바꾸면 true */
  startReport(id: string): Promise<boolean>;
  /**
   * [다시 쓰기] 판정(retry_episode): paused → not_startable → retry_limit(리포트의 유료 실행 ≥ maxRuns) →
   * global_limit(최근 7일 원가 + 평균 원가 > 주간 상한) → started(startReport)
   */
  retryReport(a: { id: string; estCost: number; maxRuns: number }): Promise<RetryOutcome>;
  /** running 리포트에만 쓴다 */
  saveProgress(id: string, notes: unknown): Promise<void>;
  /**
   * 상태와 상관없이 덮어쓴다. 단 failed인데 앞서 저장한 content가 있으면(partial 다시 쓰기 실패) partial·앞의 content로 두고 errorCode만 바꾼다.
   * usage가 있으면 사용량 원장에 원가를 남긴다(대화가 지워졌어도). 실행 한 번에 한 번만 부른다(usage 한 행 = 유료 실행 한 번)
   */
  finishReport(a: {
    id: string;
    status: string;
    content: unknown;
    model: string | null;
    stopReason: string | null;
    errorCode: string | null;
    usage: Usage | null;
    cost: number;
  }): Promise<void>;
  /** settings.paused_until을 쓴다(set_paused). null이면 정지를 푼다 */
  setPaused(until: Date | null): Promise<void>;
  /** settings.paused_until. 건 적이 없거나 풀어 두었으면 null. 지난 시각일 수 있다(isPaused로 비교한다) */
  getPausedUntil(): Promise<Date | null>;
  /** 대화·리포트·피드백을 지운다. claim 원장과 사용량 원장은 남는다 */
  deleteConversation(id: string, inviteId: string): Promise<boolean>;
  /**
   * 공유 토큰 해시를 쓴다(null이면 폐기). `expectHash`를 주면 지금 토큰 해시가 그 값(null 포함)일 때만 쓴다(읽고 쓰는 사이의 폐기·중복 발급을 막는다).
   * 안 주면 무조건 쓴다(폐기용). 대화가 없거나 조건이 안 맞으면 false
   */
  setShare(id: string, inviteId: string, share: { tokenHash: string | null; expectHash?: string | null }): Promise<boolean>;
  getByShareHash(hash: string): Promise<ConversationRow | null>;

  // ── 관리자 화면(v3.5) ──
  /** 모든 초대 코드(폐기 포함). 만든 순 최신 먼저(같으면 id 순). 이번 주기 사용 수는 admin_invites()가 센다 */
  listInvites(): Promise<InviteListRow[]>;
  /** 새 코드 한 행. DB에는 해시만 넣는다(scripts/invite.ts add와 같은 규칙). 화면에서 만드는 코드는 관리자가 아니다 */
  createInvite(a: { codeHash: string; label: string; monthlyLimit: number; unlimited: boolean }): Promise<{ id: string }>;
  /** 아직 폐기 안 된 코드를 폐기하면 true. 없거나 이미 폐기됐으면 false */
  revokeInvite(id: string): Promise<boolean>;
  /**
   * 폐기한 코드를 지운다(v3.6). 폐기 전이면 not_revoked, 없으면 not_found.
   * 그 코드로 만든 대화·claim 원장 행은 남고 invite_id만 null이 된다(DB on delete set null): 보관 기간·하루 건수·주간 상한 셈은 그대로다
   */
  deleteInvite(id: string): Promise<"deleted" | "not_found" | "not_revoked">;
  /** 운영 설정과 이번 주기·최근 7일 원가(admin_overview()) */
  getOverview(): Promise<ServiceOverview>;
  /** 주간 상한·월 예산을 바꾼다(준 값만) */
  updateSettings(a: { weeklyCapUsd?: number; monthlyBudgetUsd?: number }): Promise<void>;
  /** v3.6 settings.api_key_slot: 새 리포트·다시 쓰기가 쓰는 Anthropic 키 자리(1·2). 새 DB는 1 */
  getApiKeySlot(): Promise<ApiKeySlot>;
  setApiKeySlot(slot: ApiKeySlot): Promise<void>;
}

/** 지금(now ms) 새 생성을 멈춰 둔 상태인가. claim_conversation의 paused 판정(paused_until > now())과 같은 비교다 */
export async function isPaused(repo: AppRepo, now: number): Promise<boolean> {
  const until = await repo.getPausedUntil();
  return until !== null && until.getTime() > now;
}

/** 프로덕션인데 DB 키가 없다. 라우트가 503으로 바꾼다 */
export class NotReadyError extends Error {
  readonly status = 503;
}

// ===== memoryRepo =====

const DAY_MS = 86_400_000;
const SEOUL_OFFSET_MS = 9 * 3_600_000; // Asia/Seoul은 서머타임이 없다
const STATUSES = new Set(["queued", "running", "done", "partial", "failed", "refused", "safety"]);
const STARTABLE = new Set(["queued", "failed", "partial"]);
/** 평균 원가 표본에서 '끝난' 리포트 */
const FINISHED = new Set(["done", "partial", "refused", "safety"]);
const CONCEPTS = new Set(["group", "couple"]);
const TONES = new Set<string>(TONE_KEYS);
const KINDS = new Set(["pair", "group", "work"]);

/** cost_usd_est numeric(10,4)처럼 1만분의 1달러 정수로 들고 있어 합계가 정확하다 */
const toUnits = (usd: number) => Math.round(usd * 10_000);
const toUsd = (units: number) => units / 10_000;
/** ms → 서울 날짜(그날 0시 UTC의 ms로 나타낸다) */
function seoulDay(ms: number): number {
  const d = new Date(ms + SEOUL_OFFSET_MS);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}
/** 서울 날짜 → 그날 서울 0시의 ms */
const seoulMidnight = (day: number) => day - SEOUL_OFFSET_MS;
/** analytalk.cycle_start: day 이하에서 가장 가까운 anchor 일 */
function cycleStart(day: number, anchor: number): number {
  const shifted = new Date(day - (anchor - 1) * DAY_MS);
  return Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), 1) + (anchor - 1) * DAY_MS;
}
/** 서울 날짜 → YYYY-MM-DD */
const dayText = (day: number) => new Date(day).toISOString().slice(0, 10);
function plusMonth(day: number): number {
  const d = new Date(day);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}
/** jsonb ->> 처럼 문자열로. 없거나 JSON null이면 null */
const text = (v: unknown): string | null =>
  v == null ? null : typeof v === "string" ? v : typeof v === "object" ? JSON.stringify(v) : String(v);
const num = (v: unknown): number | null => (v == null ? null : Number(v));
/** timestamptz 값은 두 저장소 모두 ISO(UTC) 문자열로 돌려준다. 시각이 아니면 SQL 캐스트처럼 던진다 */
const isoOf = (v: unknown): string | null => (v == null ? null : new Date(text(v) as string).toISOString());
const clone = <T>(v: T): T => (v === undefined ? v : structuredClone(v));

/** 리포트 행(episodes n = 1) 중 규칙과 ConversationRow가 읽는 열만 둔다(model_served·stop_reason·started_at·finished_at은 읽는 곳이 없다) */
interface MemReport {
  status: string;
  content: unknown;
  progress: unknown;
  errorCode: string | null;
}

interface MemConversation {
  id: string;
  inviteId: string | null;
  concept: string;
  tone: string;
  kind: string | null;
  promptVersion: string;
  periodStart: string | null;
  periodEnd: string | null;
  cutoffAt: string | null;
  msgTotal: number | null;
  msgSent: number | null;
  displayNames: unknown;
  stats: unknown;
  payloadSha256: string;
  shareTokenHash: string | null;
  createdAt: number;
  expiresAt: number;
  /** null이면 결산만 만든 대화(episodes 행이 없다) */
  report: MemReport | null;
}

/** 결산만 만든 대화의 리포트 자리 */
const noReport = (): ReportRow => ({ status: NO_REPORT, content: null, progress: null, errorCode: null });

function toRow(c: MemConversation): ConversationRow {
  return clone({
    id: c.id,
    inviteId: c.inviteId,
    concept: c.concept,
    tone: c.tone,
    kind: c.kind,
    periodStart: c.periodStart,
    periodEnd: c.periodEnd,
    cutoffAt: c.cutoffAt,
    msgTotal: c.msgTotal,
    msgSent: c.msgSent,
    displayNames: c.displayNames,
    stats: c.stats,
    payloadSha256: c.payloadSha256,
    shareTokenHash: c.shareTokenHash,
    expiresAt: new Date(c.expiresAt).toISOString(),
    report: c.report ?? noReport(),
  }) as ConversationRow;
}

/** memoryRepo에 미리 넣는 초대 코드. label이 없으면 "seed" */
export interface SeedInvite {
  code: string;
  monthlyLimit: number;
  revoked?: boolean;
  unlimited?: boolean;
  admin?: boolean;
  label?: string;
}

interface MemInvite {
  id: string;
  codeHash: string;
  label: string;
  monthlyLimit: number;
  unlimited: boolean;
  admin: boolean;
  createdAt: number;
  revokedAt: number | null;
}

/** DB 규칙을 TS로 재현한 저장소. 시각은 Date.now()가 DB의 now()다. pg_cron(fail_stale_episodes·purge_expired)은 돌리지 않는다 */
export function memoryRepo(seed: { invites?: SeedInvite[] } = {}): AppRepo {
  const invites = new Map<string, MemInvite>();
  const addInvite = (a: Omit<MemInvite, "id" | "createdAt">, now: number) => {
    // code_hash unique
    for (const other of invites.values()) if (other.codeHash === a.codeHash) throw new Error("[memoryRepo] code_hash unique");
    const id = randomUUID();
    invites.set(id, { id, createdAt: now, ...a });
    return id;
  };
  for (const invite of seed.invites ?? []) {
    const now = Date.now();
    addInvite(
      {
        codeHash: hashCode(invite.code),
        label: invite.label ?? "seed",
        monthlyLimit: invite.monthlyLimit,
        unlimited: invite.unlimited ?? false,
        admin: invite.admin ?? false,
        revokedAt: invite.revoked ? now : null,
      },
      now,
    );
  }
  /** analytalk.settings(id = 1). 새 DB의 기본값(lib/config와 같다) */
  const settings = {
    weeklyCapUsd: WEEKLY_CAP_USD,
    monthlyBudgetUsd: MONTHLY_BUDGET_USD,
    cycleAnchorDay: CYCLE_ANCHOR_DAY,
    pausedUntil: null as number | null,
    apiKeySlot: 1 as ApiKeySlot,
  };
  const conversations = new Map<string, MemConversation>();
  /**
   * analytalk.claims. 대화가 지워지면 conversationId만 null이 되고 excluded는 마지막 값으로 굳는다.
   * unlimited(v3.6): 만들 때 코드가 한도 없는 코드였는지. 코드를 지워 inviteId가 null이 돼도 하루 건수에서 계속 뺀다
   */
  const claims: { inviteId: string | null; conversationId: string | null; createdAt: number; excluded: boolean; unlimited: boolean }[] = [];
  /** analytalk.usage_events 중 규칙이 읽는 열. 앱 행뿐이고 모두 리포트(n = 1)의 실행이다 */
  const usage: { conversationId: string | null; at: number; costUnits: number }[] = [];

  const live = (c: MemConversation, now: number) => c.expiresAt > now;
  const reportOf = (id: string) => conversations.get(id)?.report;
  const sumUnits = (rows: { costUnits: number }[]) => rows.reduce((s, u) => s + u.costUnits, 0);
  const pausedAt = (now: number) => settings.pausedUntil !== null && settings.pausedUntil > now;
  /** 지금 크레딧 주기의 시작일(서울 날짜) */
  const cycleOf = (now: number) => cycleStart(seoulDay(now), settings.cycleAnchorDay);
  /** 이번 주기 그 코드의 claim 원장 행 중 한도에 세는 수(claim_conversation 4번, admin_invites의 used) */
  const usedSince = (inviteId: string, cycleFrom: number) =>
    claims.filter((k) => k.inviteId === inviteId && k.createdAt >= cycleFrom && !k.excluded).length;
  /** start_episode: content는 그대로 둔다(finish_episode가 덮어쓴다) */
  const start = (r: MemReport) => Object.assign(r, { status: "running", errorCode: null, progress: null });

  /** episodes_sync_claim 트리거: 리포트가 refused이거나 error_code = 'limit'이면 원장에서 뺀다 */
  function syncExcluded(id: string) {
    const c = conversations.get(id);
    if (!c?.report) return;
    const excluded = c.report.status === "refused" || c.report.errorCode === "limit";
    for (const k of claims) if (k.conversationId === id) k.excluded = excluded;
  }

  /** find_duplicate: 만료 안 된 같은 요청(코드·payload·컨셉·말투·프롬프트 버전) 중 가장 최근 것. SQL의 = null처럼 null 키는 맞지 않는다 */
  function duplicateOf(
    a: { inviteId: string; sha: string; concept: string; tone: string | null; promptVersion: string | null },
    now: number,
  ): string | null {
    let best: MemConversation | null = null;
    for (const c of conversations.values()) {
      if (c.inviteId !== a.inviteId || c.payloadSha256 !== a.sha || c.concept !== a.concept) continue;
      if (a.tone === null || c.tone !== a.tone) continue;
      if (a.promptVersion === null || c.promptVersion !== a.promptVersion || !live(c, now)) continue;
      if (!best || c.createdAt >= best.createdAt) best = c;
    }
    return best?.id ?? null;
  }

  /** conversations 1행. report가 null이면 리포트 행이 없다(결산만) */
  function insert(
    a: { inviteId: string; concept: string; payloadSha256: string; meta: Record<string, unknown> },
    report: MemReport | null,
    now: number,
  ): string {
    // 열 제약(check·not null)을 넣기 전에 확인한다. 걸리면 SQL처럼 아무것도 만들지 않는다
    const kind = text(a.meta.kind);
    const tone = text(a.meta.tone);
    const promptVersion = text(a.meta.prompt_version);
    if (!CONCEPTS.has(a.concept) || (kind !== null && !KINDS.has(kind))) throw new Error("[memoryRepo] concept/kind check");
    // tone not null + check(말투 7개, 20261201090000_analytalk_roast). SQL처럼 기본값으로 채우지 않는다
    if (tone === null || !TONES.has(tone)) throw new Error("[memoryRepo] tone check");
    if (promptVersion === null || a.meta.display_names == null || a.meta.stats == null) {
      throw new Error("[memoryRepo] prompt_version/display_names/stats not null");
    }
    const id = randomUUID();
    conversations.set(id, {
      id,
      inviteId: a.inviteId,
      concept: a.concept,
      tone,
      kind,
      promptVersion,
      periodStart: text(a.meta.period_start),
      periodEnd: text(a.meta.period_end),
      cutoffAt: isoOf(a.meta.cutoff_at),
      msgTotal: num(a.meta.msg_total),
      msgSent: num(a.meta.msg_sent),
      displayNames: clone(a.meta.display_names),
      stats: clone(a.meta.stats),
      payloadSha256: a.payloadSha256,
      shareTokenHash: null,
      createdAt: now,
      expiresAt: now + RETENTION_DAYS * DAY_MS,
      report,
    });
    return id;
  }

  /** 진행 중 대화: 리포트가 running이거나, queued이고 만든 지 24시간 안 */
  function inProgressCount(now: number): number {
    let count = 0;
    for (const c of conversations.values()) {
      if (!live(c, now) || !c.report) continue;
      const { status } = c.report;
      if (status === "running" || (status === "queued" && c.createdAt > now - DAY_MS)) count++;
    }
    return count;
  }

  /** avg_conversation_cost: 최근 30일에 만든 대화 중 리포트가 끝난 대화의 대화당 원가 평균(1만분의 1달러). 표본 3건 미만이거나 0 이하면 추정값 */
  function averageUnits(now: number, estCost: number): number {
    const samples = [...conversations.values()].filter((c) => c.createdAt >= now - 30 * DAY_MS && c.report !== null && FINISHED.has(c.report.status));
    const avg = samples.length ? samples.reduce((s, c) => s + sumUnits(usage.filter((u) => u.conversationId === c.id)), 0) / samples.length : 0;
    return samples.length < 3 || avg <= 0 ? estCost * 10_000 : avg;
  }

  return {
    async ping() {
      return true;
    },

    async findInvite(codeHash) {
      for (const invite of invites.values()) if (invite.codeHash === codeHash) return { id: invite.id, revoked: invite.revokedAt !== null };
      return null;
    },

    async getInvite(id) {
      const invite = invites.get(id);
      return invite ? { id: invite.id, revoked: invite.revokedAt !== null, monthlyLimit: invite.monthlyLimit, admin: invite.admin } : null;
    },

    async findDuplicate(a) {
      return duplicateOf({ inviteId: a.inviteId, sha: a.payloadSha256, concept: a.concept, tone: a.tone, promptVersion: a.promptVersion }, Date.now());
    },

    // claim_conversation: 1 duplicate → 2 paused → 3 revoked → 4 invite_limit → 5 global_limit → 6 daily_limit → 7 created.
    // v3.4.1(20261201100000_analytalk_unlimited): unlimited 코드는 4·5·6을 건너뛰고, 그 코드의 claim은 다른 코드의 오늘 건수에 세지 않는다
    // await가 없어 한 번에 끝난다(SQL의 advisory lock과 같은 효과)
    async claim(a) {
      if (!(a.estCost > 0)) throw new Error("[memoryRepo] invalid est cost");
      const now = Date.now();
      const promptVersion = text(a.meta.prompt_version);
      const tone = text(a.meta.tone);

      const duplicate = duplicateOf({ inviteId: a.inviteId, sha: a.payloadSha256, concept: a.concept, tone, promptVersion }, now);
      if (duplicate) return { id: duplicate, outcome: "duplicate" };
      if (pausedAt(now)) return { id: null, outcome: "paused" };
      const invite = invites.get(a.inviteId);
      if (!invite || invite.revokedAt !== null) return { id: null, outcome: "revoked" };

      const today = seoulDay(now);
      const cycle = cycleOf(now);
      const cycleFrom = seoulMidnight(cycle);
      const daysLeft = Math.round((plusMonth(cycle) - today) / DAY_MS);

      if (!invite.unlimited) {
        if (usedSince(a.inviteId, cycleFrom) >= invite.monthlyLimit) return { id: null, outcome: "invite_limit" };

        const avg = averageUnits(now, a.estCost);
        const inProgress = inProgressCount(now);
        const weekUnits = sumUnits(usage.filter((u) => u.at > now - 7 * DAY_MS));
        if (weekUnits + (inProgress + 1) * avg > toUnits(settings.weeklyCapUsd)) return { id: null, outcome: "global_limit" };

        const cycleUnits = sumUnits(usage.filter((u) => u.at >= cycleFrom));
        const todayCount = claims.filter((k) => k.createdAt >= seoulMidnight(today) && !k.unlimited).length;
        const perDay = Math.floor((toUnits(settings.monthlyBudgetUsd) - cycleUnits - inProgress * avg) / daysLeft / avg);
        if (todayCount >= perDay) return { id: null, outcome: "daily_limit" };
      }

      const id = insert(a, { status: "queued", content: null, progress: null, errorCode: null }, now);
      claims.push({ inviteId: a.inviteId, conversationId: id, createdAt: now, excluded: false, unlimited: invite.unlimited });
      return { id, outcome: "created" };
    },

    async createRecap(a) {
      const now = Date.now();
      const same = { inviteId: a.inviteId, sha: a.payloadSha256, concept: a.concept, tone: text(a.meta.tone), promptVersion: RECAP_ONLY_VERSION };
      const duplicate = duplicateOf(same, now);
      if (duplicate) return { id: duplicate, outcome: "duplicate" };
      const recent = [...conversations.values()].filter(
        (c) => c.inviteId === a.inviteId && c.promptVersion === RECAP_ONLY_VERSION && c.createdAt > now - DAY_MS,
      );
      if (recent.length >= a.maxPerDay) return { id: null, outcome: "recap_limit" };
      return { id: insert({ ...a, meta: { ...a.meta, prompt_version: RECAP_ONLY_VERSION } }, null, now), outcome: "created" };
    },

    async getConversation(id) {
      const c = conversations.get(id);
      return c && live(c, Date.now()) ? toRow(c) : null;
    },

    async startReport(id) {
      const r = reportOf(id);
      if (!r || !STARTABLE.has(r.status)) return false;
      start(r);
      syncExcluded(id);
      return true;
    },

    // retry_episode: claim과 같이 await 없이 한 번에 판정하고 시작한다. 이번 실행 몫은 평균 원가 전체다(따라 도는 편이 없다)
    async retryReport(a) {
      if (!(a.estCost > 0) || !(a.maxRuns >= 1)) throw new Error("[memoryRepo] invalid retry args");
      const now = Date.now();
      if (pausedAt(now)) return "paused";
      const c = conversations.get(a.id);
      if (!c?.report || !live(c, now) || !STARTABLE.has(c.report.status)) return "not_startable";
      if (usage.filter((u) => u.conversationId === a.id).length >= a.maxRuns) return "retry_limit";
      const weekUnits = sumUnits(usage.filter((u) => u.at > now - 7 * DAY_MS));
      if (weekUnits + averageUnits(now, a.estCost) > toUnits(settings.weeklyCapUsd)) return "global_limit";
      start(c.report);
      syncExcluded(a.id);
      return "started";
    },

    async saveProgress(id, notes) {
      const r = reportOf(id);
      if (r?.status === "running") r.progress = clone(notes);
    },

    async finishReport(a) {
      if (!STATUSES.has(a.status)) throw new Error("[memoryRepo] episode status check");
      const now = Date.now();
      const c = conversations.get(a.id);
      if (c?.report) {
        // partial 다시 쓰기가 실패하면 앞의 글을 남긴다(finish_episode와 같다)
        const keep = a.status === "failed" && c.report.content != null;
        Object.assign(c.report, {
          status: keep ? "partial" : a.status,
          content: keep ? c.report.content : clone(a.content),
          errorCode: a.errorCode,
        });
        syncExcluded(a.id);
      }
      if (a.usage !== null && typeof a.usage === "object") {
        usage.push({ conversationId: c ? c.id : null, at: now, costUnits: toUnits(a.cost) });
      }
    },

    async setPaused(until) {
      settings.pausedUntil = until === null ? null : until.getTime();
    },

    async getPausedUntil() {
      return settings.pausedUntil === null ? null : new Date(settings.pausedUntil);
    },

    async deleteConversation(id, inviteId) {
      const c = conversations.get(id);
      if (!c || c.inviteId !== inviteId) return false;
      conversations.delete(id);
      for (const u of usage) if (u.conversationId === id) u.conversationId = null;
      for (const k of claims) if (k.conversationId === id) k.conversationId = null;
      return true;
    },

    async setShare(id, inviteId, share) {
      const c = conversations.get(id);
      if (!c || c.inviteId !== inviteId || !live(c, Date.now())) return false;
      if (share.expectHash !== undefined && c.shareTokenHash !== share.expectHash) return false;
      if (share.tokenHash !== null) {
        for (const other of conversations.values()) {
          if (other.id !== id && other.shareTokenHash === share.tokenHash) throw new Error("[memoryRepo] share_token_hash unique");
        }
      }
      c.shareTokenHash = share.tokenHash;
      return true;
    },

    async getByShareHash(hash) {
      const now = Date.now();
      for (const c of conversations.values()) if (c.shareTokenHash === hash && live(c, now)) return toRow(c);
      return null;
    },

    // admin_invites(): order by created_at desc, id
    async listInvites() {
      const cycleFrom = seoulMidnight(cycleOf(Date.now()));
      return [...invites.values()]
        .sort((x, y) => y.createdAt - x.createdAt || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))
        .map((i) => ({
          id: i.id,
          label: i.label,
          monthlyLimit: i.monthlyLimit,
          unlimited: i.unlimited,
          admin: i.admin,
          createdAt: new Date(i.createdAt).toISOString(),
          revokedAt: i.revokedAt === null ? null : new Date(i.revokedAt).toISOString(),
          used: usedSince(i.id, cycleFrom),
        }));
    },

    // 화면에서 만드는 코드는 admin = false(열 기본값)
    async createInvite(a) {
      return { id: addInvite({ codeHash: a.codeHash, label: a.label, monthlyLimit: a.monthlyLimit, unlimited: a.unlimited, admin: false, revokedAt: null }, Date.now()) };
    },

    async revokeInvite(id) {
      const invite = invites.get(id);
      if (!invite || invite.revokedAt !== null) return false;
      invite.revokedAt = Date.now();
      return true;
    },

    // 폐기한 코드만 지운다. 대화·claim 원장은 invite_id만 비운다(conversations·claims 외래 키 on delete set null)
    async deleteInvite(id) {
      const invite = invites.get(id);
      if (!invite) return "not_found";
      if (invite.revokedAt === null) return "not_revoked";
      invites.delete(id);
      for (const c of conversations.values()) if (c.inviteId === id) c.inviteId = null;
      for (const k of claims) if (k.inviteId === id) k.inviteId = null;
      return "deleted";
    },

    // admin_overview(): 이번 주기 원가는 claim의 v_cycle_cost, 최근 7일은 v_week_cost와 같은 범위다
    async getOverview() {
      const now = Date.now();
      const cycle = cycleOf(now);
      return {
        pausedUntil: settings.pausedUntil === null ? null : new Date(settings.pausedUntil).toISOString(),
        weeklyCapUsd: settings.weeklyCapUsd,
        monthlyBudgetUsd: settings.monthlyBudgetUsd,
        cycleAnchorDay: settings.cycleAnchorDay,
        cycleStart: dayText(cycle),
        cycleCostUsd: toUsd(sumUnits(usage.filter((u) => u.at >= seoulMidnight(cycle)))),
        weekCostUsd: toUsd(sumUnits(usage.filter((u) => u.at > now - 7 * DAY_MS))),
      };
    },

    async updateSettings(a) {
      if (a.weeklyCapUsd !== undefined) settings.weeklyCapUsd = a.weeklyCapUsd;
      if (a.monthlyBudgetUsd !== undefined) settings.monthlyBudgetUsd = a.monthlyBudgetUsd;
    },

    async getApiKeySlot() {
      return settings.apiKeySlot;
    },

    async setApiKeySlot(slot) {
      if (slot !== 1 && slot !== 2) throw new Error("[repo] setApiKeySlot: 1·2만 된다");
      settings.apiKeySlot = slot;
    },
  };
}

// ===== Supabase =====

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** PostgREST 오류는 코드만 남긴다. details에 행 값(표시 이름·통계)이 들어갈 수 있다 */
function check<T>(op: string, r: { data: T; error: { code?: string } | null }): T {
  if (r.error) throw new Error(`[repo] ${op} 실패 (${r.error.code ?? "unknown"})`);
  return r.data;
}

// share_scope·share_hidden은 v1 호환으로 남긴 열이라 읽지 않는다. 남은 v1 대화의 2~4편 행도 임베드에 오지만 fromDb가 버린다
const CONVERSATION_COLUMNS =
  "id, invite_id, prompt_version, concept, tone, kind, period_start, period_end, cutoff_at, msg_total, msg_sent, display_names, stats, payload_sha256, " +
  "share_token_hash, expires_at, episodes(n, status, content, progress, error_code)";

interface DbConversation {
  id: string;
  invite_id: string | null;
  prompt_version: string;
  concept: ConversationRow["concept"];
  tone: Tone;
  kind: ConversationRow["kind"];
  period_start: string;
  period_end: string;
  cutoff_at: string;
  msg_total: number;
  msg_sent: number;
  display_names: string[];
  stats: ChatStats;
  payload_sha256: string;
  share_token_hash: string | null;
  expires_at: string;
  episodes: { n: number; status: string; content: StoredReport | null; progress: unknown; error_code: string | null }[];
}

/** 리포트 행(n = 1)이 없으면 null. 결산만 만든 대화(prompt_version이 RECAP_ONLY_VERSION)는 원래 없으므로 그대로 돌려준다 */
function fromDb(row: DbConversation): ConversationRow | null {
  const report = row.episodes.find((e) => e.n === REPORT_N);
  if (!report && row.prompt_version !== RECAP_ONLY_VERSION) return null;
  return {
    id: row.id,
    inviteId: row.invite_id,
    concept: row.concept,
    tone: row.tone,
    kind: row.kind,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    cutoffAt: isoOf(row.cutoff_at) as string,
    msgTotal: row.msg_total,
    msgSent: row.msg_sent,
    displayNames: row.display_names,
    stats: row.stats,
    payloadSha256: row.payload_sha256,
    shareTokenHash: row.share_token_hash,
    expiresAt: isoOf(row.expires_at) as string,
    report: report ? { status: report.status, content: report.content, progress: report.progress, errorCode: report.error_code } : noReport(),
  };
}

/** admin_invites() 한 행 */
interface DbInviteRow {
  id: string;
  label: string;
  monthly_limit: number;
  unlimited: boolean;
  admin: boolean;
  created_at: string | null;
  revoked_at: string | null;
  used: number | string;
}

/** admin_overview() 한 행. numeric은 숫자나 문자열로 온다 */
interface DbOverview {
  paused_until: string | null;
  weekly_cap_usd: number | string | null;
  monthly_budget_usd: number | string | null;
  cycle_anchor_day: number | null;
  cycle_start: string | null;
  cycle_cost: number | string;
  week_cost: number | string;
}

function supabaseRepo(db: PrivilegedDb): AppRepo {
  const nowIso = () => new Date().toISOString();
  const conversations = () => db.from("conversations");
  return {
    async ping() {
      const { data, error } = await db.rpc("healthcheck");
      return !error && data === "ok";
    },

    async findInvite(codeHash) {
      const data = check("findInvite", await db.from("invites").select("id, revoked_at").eq("code_hash", codeHash).maybeSingle());
      return data ? { id: data.id, revoked: data.revoked_at !== null } : null;
    },

    async getInvite(id) {
      if (!UUID.test(id)) return null;
      const data = check("getInvite", await db.from("invites").select("id, revoked_at, monthly_limit, admin").eq("id", id).maybeSingle());
      return data ? { id: data.id, revoked: data.revoked_at !== null, monthlyLimit: data.monthly_limit, admin: data.admin === true } : null;
    },

    async findDuplicate(a) {
      const data = check(
        "findDuplicate",
        await db.rpc("find_duplicate", {
          p_invite_id: a.inviteId,
          p_payload_sha256: a.payloadSha256,
          p_concept: a.concept,
          p_tone: a.tone,
          p_prompt_version: a.promptVersion,
        }),
      );
      return (data as string | null) ?? null;
    },

    async claim(a) {
      const rows = check(
        "claim",
        await db.rpc("claim_conversation", {
          p_invite_id: a.inviteId,
          p_concept: a.concept,
          p_payload_sha256: a.payloadSha256,
          p_meta: a.meta,
          p_est_cost: a.estCost,
        }),
      ) as { out_id: string | null; out_outcome: ClaimOutcome }[];
      return { id: rows[0].out_id, outcome: rows[0].out_outcome } as ClaimResult;
    },

    // SQL 함수 없이 세 번 부른다: 같은 결산 찾기 → 하루 개수 → 넣기. 동시에 눌러 한두 개 넘거나 같은 결산이 둘 생겨도 원가가 없어 잠그지 않는다
    async createRecap(a) {
      const meta = { ...a.meta, prompt_version: RECAP_ONLY_VERSION };
      const duplicate = check(
        "createRecap",
        await db.rpc("find_duplicate", {
          p_invite_id: a.inviteId,
          p_payload_sha256: a.payloadSha256,
          p_concept: a.concept,
          p_tone: a.meta.tone,
          p_prompt_version: RECAP_ONLY_VERSION,
        }),
      ) as string | null;
      if (duplicate) return { id: duplicate, outcome: "duplicate" };
      const recent = check(
        "createRecap",
        await conversations()
          .select("id")
          .eq("invite_id", a.inviteId)
          .eq("prompt_version", RECAP_ONLY_VERSION)
          .gt("created_at", new Date(Date.now() - DAY_MS).toISOString())
          .limit(a.maxPerDay),
      );
      if ((recent ?? []).length >= a.maxPerDay) return { id: null, outcome: "recap_limit" };
      const data = check(
        "createRecap",
        await conversations()
          .insert({ ...meta, invite_id: a.inviteId, concept: a.concept, payload_sha256: a.payloadSha256 })
          .select("id")
          .single(),
      ) as { id: string };
      return { id: data.id, outcome: "created" };
    },

    async getConversation(id) {
      if (!UUID.test(id)) return null;
      const data = check(
        "getConversation",
        await conversations().select(CONVERSATION_COLUMNS).eq("id", id).gt("expires_at", nowIso()).maybeSingle(),
      );
      return data ? fromDb(data as unknown as DbConversation) : null;
    },

    async startReport(id) {
      if (!UUID.test(id)) return false;
      return check("startReport", await db.rpc("start_episode", { p_id: id, p_n: REPORT_N })) === true;
    },

    async retryReport(a) {
      if (!UUID.test(a.id)) return "not_startable";
      return check(
        "retryReport",
        await db.rpc("retry_episode", { p_id: a.id, p_n: REPORT_N, p_est_cost: a.estCost, p_max_runs: a.maxRuns }),
      ) as RetryOutcome;
    },

    async saveProgress(id, notes) {
      check("saveProgress", await db.rpc("save_progress", { p_id: id, p_n: REPORT_N, p_notes: notes }));
    },

    async finishReport(a) {
      check(
        "finishReport",
        await db.rpc("finish_episode", {
          p_id: a.id,
          p_n: REPORT_N,
          p_status: a.status,
          p_content: a.content,
          p_model: a.model,
          p_stop_reason: a.stopReason,
          p_error_code: a.errorCode,
          p_usage: a.usage,
          p_cost: a.cost,
        }),
      );
    },

    async setPaused(until) {
      check("setPaused", await db.rpc("set_paused", { p_until: until === null ? null : until.toISOString() }));
    },

    async getPausedUntil() {
      const data = check("getPausedUntil", await db.from("settings").select("paused_until").eq("id", 1).maybeSingle()) as {
        paused_until: string | null;
      } | null;
      const iso = isoOf(data?.paused_until);
      return iso === null ? null : new Date(iso);
    },

    async deleteConversation(id, inviteId) {
      if (!UUID.test(id)) return false;
      const data = check("deleteConversation", await conversations().delete().eq("id", id).eq("invite_id", inviteId).select("id"));
      return (data ?? []).length > 0;
    },

    async setShare(id, inviteId, share) {
      if (!UUID.test(id)) return false;
      // 발급 때 scope 'all'·hidden []도 써 둔다: v1 코드로 되돌려도 링크가 살아 있고 숨김이 없다
      const values = share.tokenHash === null ? { share_token_hash: null } : { share_token_hash: share.tokenHash, share_scope: "all", share_hidden: [] };
      let query = conversations()
        .update(values)
        .eq("id", id)
        .eq("invite_id", inviteId)
        .gt("expires_at", nowIso());
      if (share.expectHash === null) query = query.is("share_token_hash", null);
      else if (share.expectHash !== undefined) query = query.eq("share_token_hash", share.expectHash);
      const data = check("setShare", await query.select("id"));
      return (data ?? []).length > 0;
    },

    async getByShareHash(hash) {
      const data = check(
        "getByShareHash",
        await conversations().select(CONVERSATION_COLUMNS).eq("share_token_hash", hash).gt("expires_at", nowIso()).maybeSingle(),
      );
      return data ? fromDb(data as unknown as DbConversation) : null;
    },

    async listInvites() {
      const rows = check("listInvites", await db.rpc("admin_invites")) as DbInviteRow[] | null;
      return (rows ?? []).map((r) => ({
        id: r.id,
        label: r.label,
        monthlyLimit: r.monthly_limit,
        unlimited: r.unlimited,
        admin: r.admin,
        createdAt: isoOf(r.created_at),
        revokedAt: isoOf(r.revoked_at),
        used: Number(r.used),
      }));
    },

    async createInvite(a) {
      const data = check(
        "createInvite",
        await db
          .from("invites")
          .insert({ code_hash: a.codeHash, label: a.label, monthly_limit: a.monthlyLimit, unlimited: a.unlimited })
          .select("id")
          .single(),
      ) as { id: string };
      return { id: data.id };
    },

    async revokeInvite(id) {
      if (!UUID.test(id)) return false;
      const data = check(
        "revokeInvite",
        await db.from("invites").update({ revoked_at: nowIso() }).eq("id", id).is("revoked_at", null).select("id"),
      );
      return (data ?? []).length > 0;
    },

    async deleteInvite(id) {
      if (!UUID.test(id)) return "not_found";
      const data = check(
        "deleteInvite",
        await db.from("invites").delete().eq("id", id).not("revoked_at", "is", null).select("id"),
      );
      if ((data ?? []).length > 0) return "deleted";
      const left = check("deleteInvite", await db.from("invites").select("id").eq("id", id).maybeSingle());
      return left ? "not_revoked" : "not_found";
    },

    async getOverview() {
      const rows = check("getOverview", await db.rpc("admin_overview")) as DbOverview[] | null;
      const r = rows?.[0];
      if (!r) throw new Error("[repo] getOverview 실패 (no_settings)");
      return {
        pausedUntil: isoOf(r.paused_until),
        weeklyCapUsd: num(r.weekly_cap_usd),
        monthlyBudgetUsd: num(r.monthly_budget_usd),
        cycleAnchorDay: num(r.cycle_anchor_day),
        cycleStart: r.cycle_start,
        cycleCostUsd: Number(r.cycle_cost),
        weekCostUsd: Number(r.week_cost),
      };
    },

    async updateSettings(a) {
      const values: Record<string, number> = {};
      if (a.weeklyCapUsd !== undefined) values.weekly_cap_usd = a.weeklyCapUsd;
      if (a.monthlyBudgetUsd !== undefined) values.monthly_budget_usd = a.monthlyBudgetUsd;
      if (Object.keys(values).length === 0) return;
      check("updateSettings", await db.from("settings").update(values).eq("id", 1));
    },

    async getApiKeySlot() {
      const row = check("getApiKeySlot", await db.from("settings").select("api_key_slot").eq("id", 1).single()) as { api_key_slot: number } | null;
      return row?.api_key_slot === 2 ? 2 : 1;
    },

    async setApiKeySlot(slot) {
      check("setApiKeySlot", await db.from("settings").update({ api_key_slot: slot }).eq("id", 1));
    },
  };
}

// ===== 선택 =====

// 개발 서버가 다시 컴파일돼도 memoryRepo가 유지되게 전역에 둔다. 저장소 모양이 바뀌면 키 버전을 올린다
// V2: getPausedUntil 추가, V3: retryEpisode 추가, V4: 리포트 한 행(startReport·finishReport…)·tone, V5: 관리자(admin·목록·설정), V6: API 키 자리
const memory = globalThis as unknown as { analytalkRepoV6?: AppRepo; analytalkDevRepoV6?: AppRepo };

/** 테스트 모드의 고정 초대 코드: 일반 코드 하나 + 관리자 코드 하나(둘 다 월 99건) */
export const E2E_SEED_INVITES: SeedInvite[] = [
  { code: E2E_INVITE_CODE, monthlyLimit: 99, label: "E2E 일반" },
  { code: E2E_ADMIN_CODE, monthlyLimit: 99, label: "E2E 관리자", admin: true },
];

/** E2E → 고정 코드 memoryRepo, secret 키 있음 → Supabase, 개발에서 키 없음 → memoryRepo, 프로덕션에서 키 없음 → NotReadyError(503) */
export function getRepo(): AppRepo {
  if (isE2E()) return (memory.analytalkRepoV6 ??= memoryRepo({ invites: E2E_SEED_INVITES }));
  const db = privilegedDb();
  if (db) return supabaseRepo(db);
  if (process.env.NODE_ENV === "production") throw new NotReadyError("Supabase secret 키가 없다");
  return (memory.analytalkDevRepoV6 ??= memoryRepo());
}
