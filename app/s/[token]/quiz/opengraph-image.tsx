// /s/[token]/quiz의 공유 미리보기 카드: 공유 화면과 같은 그림(이름 없음). 공유 중인 토큰이 아니면 404
import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from "@/lib/og/card";
import { ogFacts } from "@/lib/og/facts";
import { loadSharedView } from "@/lib/server/handlers/shares";
import { getRepo } from "@/lib/server/repo";

export const dynamic = "force-dynamic";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;
export const alt = "analytalk 누가 한 말일까? 퀴즈 미리보기";

export default async function Image({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const view = await loadSharedView(getRepo(), token);
  if (!view) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return ogImage(ogFacts(view));
}
