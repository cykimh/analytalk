import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { UploadFlow } from "@/components/upload/UploadFlow";
import { isKakaoInApp } from "@/lib/client/inapp";
import { modelSettings } from "@/lib/llm/settings";
import { currentViewer } from "@/lib/server/viewer";

export const metadata: Metadata = { title: "대화 올리기 · analytalk" };

// 초대 코드 세션이 있어야 들어온다. 파일은 이 화면의 Web Worker가 읽고 서버로 올리지 않는다.
// v3.5: 관리자 코드 세션이면 맨 아래에 작은 [관리자 화면] 링크(초대 코드를 넣으면 이 화면으로 온다)
export default async function NewPage() {
  const viewer = await currentViewer();
  if (!viewer) redirect("/");
  const ua = (await headers()).get("user-agent") ?? "";
  return <UploadFlow inApp={isKakaoInApp(ua)} inputBudget={modelSettings().inputBudget} admin={viewer.admin} />;
}
