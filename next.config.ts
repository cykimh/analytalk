import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 공유·데모 미리보기 그림(lib/og/card)은 Pretendard woff를 런타임에 읽는다. 배포 묶음에 그 파일이 들어가게 한다
  outputFileTracingIncludes: {
    "/s/[token]/opengraph-image": ["./node_modules/pretendard/dist/web/static/woff-subset/Pretendard-{Regular,Bold}.subset.woff"],
    "/demo/opengraph-image": ["./node_modules/pretendard/dist/web/static/woff-subset/Pretendard-{Regular,Bold}.subset.woff"],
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
    ];
  },
};

export default nextConfig;
