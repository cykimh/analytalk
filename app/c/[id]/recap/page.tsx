import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { RecapReader } from "@/components/recap/RecapReader";
import { hasInvite } from "@/lib/server/viewer";

export const metadata: Metadata = { title: "연말결산 · analytalk" };

// 초대 코드 세션이 있어야 들어온다. 통계는 화면이 API에서 읽는다(같은 코드로 만든 대화만)
export default async function RecapPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await hasInvite())) redirect("/");
  const { id } = await params;
  return <RecapReader id={id} />;
}
