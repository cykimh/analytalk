import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";

describe("OG 글꼴 묶음(리뷰 I4)", () => {
  it("글꼴 woff 두 개와 라이선스가 저장소 안에 있다", () => {
    for (const f of ["Pretendard-Regular.subset.woff", "Pretendard-Bold.subset.woff", "LICENSE.txt"]) {
      expect(existsSync(join(process.cwd(), "lib/og/fonts", f)), f).toBe(true);
    }
  });

  it("outputFileTracingIncludes 키는 대괄호를 이스케이프한 glob이고 저장소 안 글꼴을 가리킨다", () => {
    const inc = nextConfig.outputFileTracingIncludes ?? {};
    expect(Object.keys(inc).sort()).toEqual(["/demo/opengraph-image", "/s/\\[token\\]/opengraph-image"]);
    for (const globs of Object.values(inc)) expect(globs).toEqual(["./lib/og/fonts/*.woff"]);
  });
});
