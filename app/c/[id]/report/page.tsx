import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ReportReader } from "@/components/episode/ReportReader";
import { TIP_LEAD_REPORT, TipJar } from "@/components/home/TipJar";
import { tipSettings } from "@/lib/server/tip";
import { hasInvite } from "@/lib/server/viewer";

export const metadata: Metadata = { title: "리포트 · analytalk" };

// 초대 코드 세션이 있어야 들어온다. 리포트는 화면이 API에서 읽는다(같은 코드로 만든 대화만)
// v3.9: 후원 카드는 여기서 만들어 넘긴다(QR은 서버가 그린다). 리포트가 있을 때만 맨 아래에 보인다
export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await hasInvite())) redirect("/");
  const { id } = await params;
  const tip = tipSettings();
  return <ReportReader id={id} tip={tip && <TipJar {...tip} lead={TIP_LEAD_REPORT} />} />;
}
