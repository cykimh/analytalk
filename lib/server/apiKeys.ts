// Anthropic API 키 두 자리(v3.6, 2026-12-02 사용자: "키를 하나 더 두고 관리자 화면에서 스위칭").
// 1 = Vercel env ANTHROPIC_API_KEY, 2 = ANTHROPIC_API_KEY_2(둘 다 Sensitive). 어느 자리를 쓸지는 DB settings.api_key_slot(관리자 화면)이 정한다.
// 키 값은 여기서 읽기만 하고 화면·로그·DB로 보내지 않는다(관리자 화면에는 있는지만 알린다)
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { ApiKeySlot } from "@/lib/admin/view";
import { isE2E } from "@/lib/config";
import type { AppRepo } from "./repo";

const ENV_NAME: Record<ApiKeySlot, string> = { 1: "ANTHROPIC_API_KEY", 2: "ANTHROPIC_API_KEY_2" };

type Env = Record<string, string | undefined>;

/** 그 자리의 키. 비었으면 undefined */
export function apiKeyOf(slot: ApiKeySlot, env: Env = process.env): string | undefined {
  const value = env[ENV_NAME[slot]]?.trim();
  return value ? value : undefined;
}

/** 자리마다 키가 들어 있는지(값은 내보내지 않는다) */
export function apiKeyReady(env: Env = process.env): Record<ApiKeySlot, boolean> {
  return { 1: apiKeyOf(1, env) !== undefined, 2: apiKeyOf(2, env) !== undefined };
}

/** 리포트를 쓰는 요청(새 리포트·다시 쓰기)의 클라이언트. 고른 자리에 키가 없으면 null(핸들러가 503 not_ready). E2E는 늘 null */
export async function llmClient(repo: AppRepo, env: Env = process.env): Promise<Anthropic | null> {
  if (isE2E()) return null;
  const key = apiKeyOf(await repo.getApiKeySlot(), env);
  return key ? new Anthropic({ apiKey: key, maxRetries: 0 }) : null;
}
