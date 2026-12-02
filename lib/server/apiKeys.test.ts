import { describe, expect, it } from "vitest";
import { apiKeyOf, apiKeyReady, llmClient } from "./apiKeys";
import { memoryRepo } from "./repo";

const ENV = { ANTHROPIC_API_KEY: "test-key-one", ANTHROPIC_API_KEY_2: " test-key-two " };

describe("Anthropic 키 두 자리(v3.6)", () => {
  it("자리 1은 ANTHROPIC_API_KEY, 2는 ANTHROPIC_API_KEY_2(앞뒤 빈칸은 뗀다). 비면 undefined", () => {
    expect(apiKeyOf(1, ENV)).toBe("test-key-one");
    expect(apiKeyOf(2, ENV)).toBe("test-key-two");
    expect(apiKeyOf(2, { ANTHROPIC_API_KEY_2: "  " })).toBeUndefined();
    expect(apiKeyOf(1, {})).toBeUndefined();
  });

  it("apiKeyReady는 있는지만 알린다(값은 없다)", () => {
    const ready = apiKeyReady({ ANTHROPIC_API_KEY: "test-key-one" });
    expect(ready).toEqual({ 1: true, 2: false });
    expect(JSON.stringify(ready)).not.toContain("test-key");
  });

  it("llmClient는 DB가 고른 자리의 키로 만든다. 그 자리가 비면 null", async () => {
    const repo = memoryRepo();
    expect((await llmClient(repo, ENV))?.apiKey).toBe("test-key-one");
    await repo.setApiKeySlot(2);
    expect((await llmClient(repo, ENV))?.apiKey).toBe("test-key-two");
    expect(await llmClient(repo, { ANTHROPIC_API_KEY: "test-key-one" })).toBeNull();
  });
});
