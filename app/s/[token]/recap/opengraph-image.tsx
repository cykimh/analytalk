// /s/[token]/recap의 공유 미리보기 카드(이름 없음). 결산이 없으면 공유 화면과 같은 그림, 공유 중인 토큰이 아니면 404
import { OG_CONTENT_TYPE, OG_SIZE, ogImage, recapOgImage } from "@/lib/og/card";
import { ogFacts, recapOgFacts } from "@/lib/og/facts";
import { buildRecap } from "@/lib/recap/build";
import { loadSharedView } from "@/lib/server/handlers/shares";
import { getRepo } from "@/lib/server/repo";

export const dynamic = "force-dynamic";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;
export const alt = "analytalk 연말결산 미리보기";

export default async function Image({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const view = await loadSharedView(getRepo(), token);
  if (!view) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  const recap = buildRecap(view.stats);
  return recap ? recapOgImage(recapOgFacts(recap, view.concept)) : ogImage(ogFacts(view));
}
