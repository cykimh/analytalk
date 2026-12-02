import { describe, expect, it } from "vitest";
import { TIP_URL_MAX, tipSettings } from "./tip";

describe("후원 카드 설정(v3.6)", () => {
  it("없거나 비면 null(카드 없음). 예전 계좌 값(TIP_ACCOUNT)은 쓰지 않는다", () => {
    expect(tipSettings({})).toBeNull();
    expect(tipSettings({ TIP_URL: " " })).toBeNull();
    expect(tipSettings({ TIP_ACCOUNT: "예시은행 000-0000" })).toBeNull();
  });

  it("https 송금 링크는 그대로(앞뒤 빈칸만 뗀다)", () => {
    expect(tipSettings({ TIP_URL: " https://pay.example.test/abc123 " })).toEqual({ url: "https://pay.example.test/abc123" });
  });

  it("https가 아니거나 계정 정보가 든 링크, 너무 긴 링크는 버린다", () => {
    for (const TIP_URL of ["http://pay.example.test", "javascript:alert(1)", "pay.example.test", "https://u:p@pay.example.test", `https://pay.example.test/${"a".repeat(TIP_URL_MAX)}`]) {
      expect(tipSettings({ TIP_URL })).toBeNull();
    }
  });
});
