import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)).replace(/\/$/, ""),
      // Next 의 react-server 조건 밖에서는 server-only 가 오류를 던져서 테스트에선 빈 모듈로
      "server-only": fileURLToPath(new URL("./test/server-only.ts", import.meta.url)),
    },
  },
  test: {
    // CI 러너(GitHub Actions)는 로컬보다 4~5배 느리다: 말투 × 호출마다 프롬프트를 통째로 만드는 테스트가 기본 5초를 넘어
    // report-26(448af28)부터 CI가 계속 실패했다(로컬 1~2초). 테스트마다 30초를 따로 달지 않게 전역으로 둔다
    testTimeout: 30_000,
    include: ["**/*.test.ts"],
    exclude: ["node_modules/**", ".next/**", "e2e/**"],
  },
});
