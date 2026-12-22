// /demo/recap의 미리보기 카드
import { DEMO_RECAP_YEAR, demoStats } from "@/lib/demo/report";
import { OG_CONTENT_TYPE, OG_SIZE, recapOgImage } from "@/lib/og/card";
import { recapOgFacts } from "@/lib/og/facts";
import { buildRecap } from "@/lib/recap/build";

export const dynamic = "force-dynamic";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;
export const alt = "analytalk 데모 연말결산 미리보기";

export default function Image() {
  return recapOgImage(recapOgFacts(buildRecap(demoStats, { year: DEMO_RECAP_YEAR })!, "group"));
}
