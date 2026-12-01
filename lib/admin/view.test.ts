import { describe, expect, it } from "vitest";
import { isoDate, isoDateTime, pauseText, usageText, usdText } from "./view";

describe("관리자 화면 문구", () => {
  it("달러는 소수 둘째 자리까지, DB null은 없음", () => {
    expect(usdText(22.5)).toBe("$22.50");
    expect(usdText(1.2345)).toBe("$1.23");
    expect(usdText(0)).toBe("$0.00");
    expect(usdText(null)).toBe("없음");
  });

  it("날짜·시각은 서울 기준", () => {
    expect(isoDate("2026-11-30T15:00:00.000Z")).toBe("2026-12-01");
    expect(isoDate(null)).toBe("-");
    expect(isoDateTime("2026-11-30T15:05:00.000Z")).toBe("2026-12-01 00:05");
  });

  it("상태 한 줄: 운영 중 / 직접 멈춤 / 자동 정지(풀리는 시각)", () => {
    expect(pauseText({ paused: false, manualPause: false, pausedUntil: null })).toContain("운영 중");
    expect(pauseText({ paused: false, manualPause: false, pausedUntil: "2026-01-01T00:00:00.000Z" })).toContain("운영 중");
    expect(pauseText({ paused: true, manualPause: true, pausedUntil: "9999-12-31T00:00:00.000Z" })).toContain("[다시 열기]");
    expect(pauseText({ paused: true, manualPause: false, pausedUntil: "2026-11-30T15:00:00.000Z" })).toBe(
      "한도 오류로 2026-12-01 00:00(서울)까지 자동으로 멈춰 있어요.",
    );
  });

  it("사용 수: 한도가 있으면 N / 한도, 없으면 한도 없음", () => {
    expect(usageText({ used: 2, monthlyLimit: 3, unlimited: false })).toBe("이번 주기 2 / 3건");
    expect(usageText({ used: 7, monthlyLimit: 3, unlimited: true })).toBe("이번 주기 7건 · 한도 없음");
  });
});
