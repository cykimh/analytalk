// /s/[token]의 공유 미리보기 카드(1200×630 PNG). 공유 중인 토큰이 아니면 404(공유를 끄면 이미지도 사라진다).
// 이름은 넣지 않는다(lib/og/facts). 초대 게이트(proxy)는 /s/*를 막지 않아 쿠키 없는 크롤러도 받는다
import { ogFacts } from "@/lib/og/facts";
import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from "@/lib/og/card";
import { loadSharedView } from "@/lib/server/handlers/shares";
import { getRepo } from "@/lib/server/repo";

export const dynamic = "force-dynamic";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;
export const alt = "analytalk 대화 리포트 미리보기";

export default async function Image({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const view = await loadSharedView(getRepo(), token);
  if (!view) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return ogImage(ogFacts(view));
}
