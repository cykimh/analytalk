import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { SharedReport } from "@/components/episode/SharedReport";
import { ogFacts, recapOgFacts } from "@/lib/og/facts";
import { ogMetadata, requestOrigin } from "@/lib/og/metadata";
import { buildQuiz } from "@/lib/quiz/build";
import { buildRecap, recapTitle } from "@/lib/recap/build";
import { loadSharedView } from "@/lib/server/handlers/shares";
import { getRepo } from "@/lib/server/repo";

// 캐시하지 않는다. 요청마다 공유 상태를 다시 읽어 폐기·삭제가 바로 반영된다
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const view = await loadSharedView(getRepo(), token);
  if (!view) return { title: "공유된 리포트 · analytalk", robots: { index: false, follow: false } };
  // 미리보기는 이름 없이 연재 제목·말투·숫자만이다(R4). 이미지는 같은 폴더의 opengraph-image가 붙인다
  const only = view.recapOnly ? buildRecap(view.stats) : null;
  return ogMetadata(only ? recapOgFacts(only, view.concept) : ogFacts(view), await requestOrigin());
}

export default async function SharedPage({ params }: Props) {
  const { token } = await params;
  const view = await loadSharedView(getRepo(), token);
  if (!view) notFound();
  // v4.3: 결산만 만든 대화는 보여 줄 리포트가 없다
  if (view.recapOnly) redirect(`/s/${token}/recap`);

  // v3.17: 리포트 속 인용으로 퀴즈를 낼 수 있으면 리포트 위에 [퀴즈 풀기] 안내
  const count = view.report ? buildQuiz(view.report, view.stats).length : 0;
  // v4.0: 통계로 연말결산을 낼 수 있으면(10월~이듬해 2월 대화) [결산 보기] 안내
  const recap = buildRecap(view.stats);
  return (
    <SharedReport
      view={view}
      quiz={{ href: `/s/${token}/quiz`, count }}
      recap={recap ? { href: `/s/${token}/recap`, title: recapTitle(recap.year, view.concept) } : undefined}
    />
  );
}
