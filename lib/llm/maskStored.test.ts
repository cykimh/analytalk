import { describe, expect, it } from "vitest";
import { demoReport } from "@/lib/demo/report";
import { maskStoredReport } from "./maskStored";

describe("maskStoredReport", () => {
  it("null은 그대로, 모든 글(중첩 포함)의 비밀번호를 가리고 원본은 바꾸지 않는다", () => {
    expect(maskStoredReport(null)).toBeNull();
    const src = structuredClone(demoReport);
    src.sections[0].paragraphs[0].text = "도어락 비번 1234 였다";
    const out = maskStoredReport(src)!;
    expect(out.sections[0].paragraphs[0].text).toBe("도어락 비번 [비번] 였다");
    expect(src.sections[0].paragraphs[0].text).toContain("1234");
    expect(out.headline).toBe(demoReport.headline);
  });
});
