// dev 미리보기: 리포트 화면 하나를 가짜 데이터로 그린다. /dev/preview/home·report·share. 프로덕션은 404
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SharedReport } from "@/components/episode/SharedReport";
import { TIP_LEAD_REPORT, TipJar } from "@/components/home/TipJar";
import { tipQr } from "@/lib/server/tip";
import { previewShared } from "../data";
import { devOnly } from "../gate";
import { PreviewNav } from "../PreviewNav";
import { PreviewScreen } from "./PreviewScreen";

export const metadata: Metadata = { title: "미리보기 · analytalk", robots: { index: false, follow: false } };

const SCREENS = ["home", "report", "share"] as const;
/** v3.9 리포트 화면 맨 아래 후원 카드(가짜 송금 링크) */
const PREVIEW_TIP_URL = "https://pay.example.test/preview";
type Screen = (typeof SCREENS)[number];
const isScreen = (s: string): s is Screen => (SCREENS as readonly string[]).includes(s);

export default async function PreviewScreenPage({ params }: { params: Promise<{ screen: string }> }) {
  devOnly();
  const { screen } = await params;
  if (!isScreen(screen)) notFound();
  return (
    <>
      <PreviewNav current={screen} />
      {screen === "share" ? <SharedReport view={previewShared} /> : <PreviewScreen screen={screen} tip={<TipJar url={PREVIEW_TIP_URL} qr={tipQr(PREVIEW_TIP_URL)} lead={TIP_LEAD_REPORT} />} />}
    </>
  );
}
