// /demo/quiz의 미리보기 카드: 데모와 같은 그림
import { demoReport, demoStats } from "@/lib/demo/report";
import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from "@/lib/og/card";
import { ogFacts } from "@/lib/og/facts";

export const dynamic = "force-dynamic";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;
export const alt = "analytalk 데모 퀴즈 미리보기";

export default function Image() {
  return ogImage(ogFacts({ concept: "group", tone: "fact", stats: demoStats, report: demoReport }));
}
