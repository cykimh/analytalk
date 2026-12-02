// 관리자 화면(/admin, v3.5)이 받는 모양과 보이는 문구. 서버(lib/server/handlers/admin)와 화면(components/admin)이 같이 쓴다.
// 코드 원문·해시는 여기 없다(원문은 만든 응답의 code에 한 번만 실린다).
import { kstDate } from "@/components/stats/format";

/** 초대 코드 한 줄. self = 지금 이 화면을 연 관리자 코드(폐기할 수 없다) */
export interface AdminInvite {
  id: string;
  /** 운영자만 알아보는 별칭(실명이 아니다) */
  label: string;
  monthlyLimit: number;
  unlimited: boolean;
  admin: boolean;
  createdAt: string | null;
  revokedAt: string | null;
  /** 이번 주기에 한도로 센 리포트 수(claim 원장, 지운 대화 포함) */
  used: number;
  self: boolean;
}

/** 운영 설정과 현황. paused·manualPause는 서버가 응답 시각으로 정한다(화면이 시계를 읽지 않아 서버·브라우저 렌더가 같다) */
/** Anthropic API 키 자리(v3.6): 1 = ANTHROPIC_API_KEY, 2 = ANTHROPIC_API_KEY_2 */
export type ApiKeySlot = 1 | 2;

export interface AdminSettings {
  pausedUntil: string | null;
  /** 지금 새 리포트를 막고 있다 */
  paused: boolean;
  /** [지금 멈추기]로 건 정지(다시 열 때까지). 아니면 한도 오류로 걸린 자동 정지 */
  manualPause: boolean;
  weeklyCapUsd: number | null;
  monthlyBudgetUsd: number | null;
  cycleAnchorDay: number | null;
  cycleStart: string | null;
  cycleCostUsd: number;
  weekCostUsd: number;
  /** v3.6: 새 리포트·다시 쓰기가 쓰는 키 자리 */
  apiKeySlot: ApiKeySlot;
  /** v3.6: 자리마다 Vercel env에 키가 있는지(값은 없다) */
  apiKeyReady: Record<ApiKeySlot, boolean>;
}

export interface AdminView {
  invites: AdminInvite[];
  settings: AdminSettings;
}

/** API 오류 코드 → 화면 문구 */
export const ADMIN_ERROR_TEXT: Record<string, string> = {
  unauthorized: "세션이 끝났어요. 처음 화면에서 코드를 다시 넣어 주세요.",
  forbidden: "관리자 코드로 들어와야 해요.",
  bad_origin: "이 화면에서만 바꿀 수 있어요.",
  bad_request: "입력을 확인해 주세요.",
  self_revoke: "지금 쓰는 관리자 코드는 폐기할 수 없어요.",
  not_found: "이미 폐기됐거나 없는 코드예요.",
  invite_gone: "이미 지웠거나 없는 코드예요.",
  not_revoked: "폐기한 코드만 지울 수 있어요.",
  not_ready: "아직 준비 중이에요. 잠시 후 다시 시도해 주세요.",
  key_missing: "그 자리에 키가 없어요. Vercel 환경 변수에 넣고 재배포한 뒤 바꿔 주세요.",
};
export const ADMIN_FALLBACK_ERROR = "잠시 후 다시 시도해 주세요.";

/** 달러 금액. 설정이 비어 있으면(DB null) "없음" */
export const usdText = (usd: number | null) => (usd === null ? "없음" : `$${usd.toFixed(2)}`);

/** ISO 시각 → 서울 날짜 YYYY-MM-DD */
export const isoDate = (iso: string | null) => (iso === null ? "-" : kstDate(Date.parse(iso)));

/** ISO 시각 → 서울 YYYY-MM-DD HH:mm */
export function isoDateTime(iso: string): string {
  const d = new Date(Date.parse(iso) + 9 * 3_600_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${kstDate(Date.parse(iso))} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** 서비스 상태 한 줄 */
export function pauseText(s: Pick<AdminSettings, "paused" | "manualPause" | "pausedUntil">): string {
  if (!s.paused || s.pausedUntil === null) return "운영 중이에요. 새 리포트를 받아요.";
  if (s.manualPause) return "멈춰 있어요. [다시 열기]를 누를 때까지 새 리포트·다시 쓰기를 받지 않아요.";
  return `한도 오류로 ${isoDateTime(s.pausedUntil)}(서울)까지 자동으로 멈춰 있어요.`;
}

/** 이번 주기 사용 수 한 줄 */
export const usageText = (i: Pick<AdminInvite, "used" | "monthlyLimit" | "unlimited">) =>
  i.unlimited ? `이번 주기 ${i.used}건 · 한도 없음` : `이번 주기 ${i.used} / ${i.monthlyLimit}건`;
