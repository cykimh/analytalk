import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Next 16.5부터 next dev가 AGENTS.md를 만들고, 에이전트가 돌린 dev·build를 업그레이드 알림으로 멈춘다. 같은 안내가 CLAUDE.md에 있고
  // 보안 업데이트는 pnpm audit으로 보므로 둘 다 끈다
  agentRules: false,
  experimental: { agentUpgrade: false },
  // 공유·데모 미리보기 그림(lib/og/card)은 lib/og/fonts의 Pretendard woff를 런타임에 읽는다. 배포 묶음에 그 파일이 들어가게 한다.
  // 키는 picomatch glob이라 동적 경로의 대괄호는 이스케이프해야 한다("/s/[token]/..."로 쓰면 적용되지 않는다)
  outputFileTracingIncludes: {
    "/s/\\[token\\]/opengraph-image": ["./lib/og/fonts/*.woff"],
    "/demo/opengraph-image": ["./lib/og/fonts/*.woff"],
    "/s/\\[token\\]/quiz/opengraph-image": ["./lib/og/fonts/*.woff"],
    "/demo/quiz/opengraph-image": ["./lib/og/fonts/*.woff"],
    "/s/\\[token\\]/recap/opengraph-image": ["./lib/og/fonts/*.woff"],
    "/demo/recap/opengraph-image": ["./lib/og/fonts/*.woff"],
  },
  async headers() {
    return [
      {
        // 공유 화면: 검색에 남기지 않고, 토큰이 든 주소를 Referer로 흘리지 않는다
        source: "/s/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        // 데모 리포트(v2.8): 초대 코드 없이 열리지만 검색에는 남기지 않는다(페이지 메타 robots와 같이)
        source: "/demo/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      {
        // 공유 받기 서비스 워커(v3.19): 늘 새로 받아 고친 판이 바로 돈다
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
      {
        // 관리자 화면(v3.5): 관리자 코드로만 열리고 검색에 남기지 않는다(페이지 메타 robots와 같이)
        source: "/admin/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
};

export default nextConfig;
