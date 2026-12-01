import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_MODEL,
  INPUT_TOKEN_BUDGET_BY_MODEL,
  EPISODE_DEADLINE_MS,
  MAX_ANALYSIS_MONTHS,
  MAX_PAYLOAD_BYTES,
  MAX_QUOTES_PER_REPORT,
  PROMPT_STATS_MAX_MONTHS,
  WEEKLY_CAP_USD,
  isE2E,
} from "@/lib/config";
import { DEFAULT_REPORT_MAX_TOKENS } from "@/lib/llm/settings";

afterEach(() => vi.unstubAllEnvs());

describe("config", () => {
  it("PRD 수치를 그대로 쓴다", () => {
    expect(EPISODE_DEADLINE_MS).toBe(270_000);
    expect(MAX_PAYLOAD_BYTES).toBe(4_000_000);
    expect(WEEKLY_CAP_USD).toBe(22.5);
    expect(DEFAULT_MODEL).toBe("claude-sonnet-5-5");
    expect(MAX_QUOTES_PER_REPORT).toBe(30);
    expect(PROMPT_STATS_MAX_MONTHS).toBe(60);
    expect(MAX_ANALYSIS_MONTHS).toBe(60);
  });

  it("모델별 입력 예산 표에서 뒤 id가 앞 id의 접두가 아니다(먼저 맞는 행이 이긴다)", () => {
    INPUT_TOKEN_BUDGET_BY_MODEL.forEach(([id], i) => {
      for (const [prev] of INPUT_TOKEN_BUDGET_BY_MODEL.slice(0, i)) expect(id === prev || id.startsWith(`${prev}-`)).toBe(false);
    });
  });

  it("v3.6 입력 예산: 서버 countTokens 허용치(× 1.05)와 응답 몫을 더해도 모델 컨텍스트 1M을 넘지 않는다", () => {
    // 1.05는 lib/server/handlers/conversations.ts의 BUDGET_TOLERANCE, 1M은 Sonnet 5.5·Opus 5.5의 컨텍스트
    for (const [model, budget] of INPUT_TOKEN_BUDGET_BY_MODEL) {
      expect([model, budget * 1.05 + DEFAULT_REPORT_MAX_TOKENS <= 1_000_000]).toEqual([model, true]);
    }
  });

  it("Vercel에서는 E2E 모드가 꺼진다", () => {
    vi.stubEnv("ANALYTALK_E2E", "1");
    vi.stubEnv("VERCEL", "1");
    expect(isE2E()).toBe(false);
  });

  it("Vercel이 아니고 ANALYTALK_E2E=1이면 E2E 모드가 켜진다", () => {
    vi.stubEnv("ANALYTALK_E2E", "1");
    vi.stubEnv("VERCEL", "");
    expect(isE2E()).toBe(true);
  });

  it("ANALYTALK_E2E가 1이 아니면 꺼진다", () => {
    vi.stubEnv("ANALYTALK_E2E", "");
    expect(isE2E()).toBe(false);
  });
});
