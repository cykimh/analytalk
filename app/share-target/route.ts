// 안드로이드 공유(Web Share Target)의 서버 쪽 대비(v3.19). 보통은 서비스 워커(public/sw.js)가 이 POST를 브라우저 안에서 가로채 서버까지 오지 않는다.
// 서비스 워커가 없을 때(사이트 데이터를 지운 직후 등)만 여기로 온다: 본문(대화 파일)은 읽지 않고 버리고, 로그도 남기지 않고 /new로 돌려보낸다(303 → GET)
import { NextResponse } from "next/server";

export function POST(request: Request) {
  return NextResponse.redirect(new URL("/new?shared=missing", request.url), 303);
}

export function GET(request: Request) {
  return NextResponse.redirect(new URL("/new", request.url), 303);
}
