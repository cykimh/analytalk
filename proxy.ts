// 모든 요청(정적 파일 제외)의 앞단.
// - 요청마다 nonce를 만들어 CSP(nonce + strict-dynamic)를 응답에 걸고, x-nonce·CSP 요청 헤더로 렌더에 넘긴다.
//   Next는 요청 CSP 헤더에서 nonce를 읽어 자기 스크립트에 붙인다. 그래서 모든 페이지는 동적 렌더다(app/layout.tsx)
// - 초대 게이트: 세션 쿠키가 없거나 서명이 틀리면 /new·/c/*·/admin(v3.5)을 /로 보낸다. 그 밖(/·/about·/demo·/try·/s/*)은 쿠키 없이 열린다
//   (/demo는 v2.8 데모 리포트. 막지 않되 CSP는 똑같이 건다).
//   여기서는 서명·만료만 본다. 코드 폐기·관리자 여부는 API(requireInvite·requireAdmin)와 페이지(currentViewer)가 DB로 확인한다
import { type NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/config";
import { verifySession } from "@/lib/invite/session";
import { routeConfig } from "@/lib/server/env";

const GATED = /^\/(?:new|c|admin)(?:\/|$)/;

function contentSecurityPolicy(n: string, dev: boolean): string {
  // 개발 서버의 React는 오류 스택을 되살리려고 eval을 쓴다. 프로덕션에는 넣지 않는다
  return `
    default-src 'self';
    script-src 'self' 'nonce-${n}' 'strict-dynamic' https://challenges.cloudflare.com ${dev ? "'unsafe-eval'" : ""};
    style-src 'self' 'unsafe-inline';
    worker-src 'self' blob:;
    connect-src 'self';
    img-src 'self' blob: data:;
    frame-src https://challenges.cloudflare.com;
    base-uri 'none'; object-src 'none'; form-action 'self'
  `
    .replace(/\s+/g, " ")
    .replace(/ ;/g, ";")
    .trim();
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (GATED.test(pathname)) {
    const session = verifySession(request.cookies.get(SESSION_COOKIE)?.value, routeConfig().secrets.session, Date.now());
    if (!session) {
      // v4.0: 카톡 공유로 받은 파일(/new?shared=…)은 초대 없이도 통계 체험에서 열 수 있다. 파일은 서비스 워커가 이 기기에 둔 것이라 서버는 모른다
      const shared = pathname === "/new" ? request.nextUrl.searchParams.get("shared") : null;
      const to = new URL(shared === null ? "/" : "/try", request.url);
      if (shared !== null) to.searchParams.set("shared", shared);
      return NextResponse.redirect(to);
    }
  }

  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64");
  const csp = contentSecurityPolicy(nonce, process.env.NODE_ENV === "development");
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  // 정적 파일(빌드 산출물·이미지 최적화·public의 그림·아이콘)만 뺀다
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
