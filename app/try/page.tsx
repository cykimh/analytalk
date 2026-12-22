import type { Metadata } from "next";
import { headers } from "next/headers";
import { TryFlow } from "@/components/try/TryFlow";
import { isKakaoInApp } from "@/lib/client/inapp";
import { currentViewer } from "@/lib/server/viewer";

export const metadata: Metadata = { title: "우리 방 통계 보기 · analytalk", robots: { index: false, follow: false } };

// v4.0: 초대 코드 없이 누구나. 파일은 이 화면의 Web Worker가 읽고 서버로 아무것도 보내지 않는다(API·DB·AI 호출 없음)
export default async function TryPage() {
  const [viewer, ua] = await Promise.all([currentViewer(), headers().then((h) => h.get("user-agent") ?? "")]);
  return <TryFlow inApp={isKakaoInApp(ua)} invited={viewer !== null} />;
}
