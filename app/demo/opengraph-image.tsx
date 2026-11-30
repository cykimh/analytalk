// /demo의 미리보기 카드. 가짜 단톡방 리포트의 숫자로 그린다
import { demoReport, demoStats } from "@/lib/demo/report";
import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from "@/lib/og/card";
import { ogFacts } from "@/lib/og/facts";

export const dynamic = "force-dynamic";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;
export const alt = "analytalk 데모 리포트 미리보기";

export default function Image() {
  return ogImage(ogFacts({ concept: "group", tone: "fact", stats: demoStats, report: demoReport }));
}
