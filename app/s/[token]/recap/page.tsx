// /s/[token]/recap: 공유 링크로 여는 연말결산(v4.0). 공유 화면과 같은 토큰·같은 통계(loadSharedView)로 코드가 센다(lib/recap/build, AI·DB 쓰기 없음).
// v4.5: 리포트가 있으면 AI가 쓴 장면도 붙는다. AI 장면을 뺀 링크(lib/server/recapLink)로 열면 리포트가 없어 숫자만 나온다.
// 폐기·만료·삭제된 토큰이면 공유 화면과 같은 404
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageFrame } from "@/components/episode/PageState";
import { RecapStage } from "@/components/recap/RecapStage";
import { RecapEmpty, RecapView } from "@/components/recap/RecapView";
import { topPeople } from "@/components/stats/format";
import { buttonVariants } from "@/components/ui/button";
import { ogFacts, recapOgFacts } from "@/lib/og/facts";
import { ogMetadata, requestOrigin } from "@/lib/og/metadata";
import { withAi } from "@/lib/recap/ai";
import { buildRecap } from "@/lib/recap/build";
import { loadSharedView } from "@/lib/server/handlers/shares";
import { getRepo } from "@/lib/server/repo";

// 캐시하지 않는다. 요청마다 공유 상태를 다시 읽어 폐기·삭제가 바로 반영된다
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const view = await loadSharedView(getRepo(), token);
  if (!view) return { title: "공유된 리포트 · analytalk", robots: { index: false, follow: false } };
  // 미리보기에는 이름을 넣지 않는다(R4): 결산 제목과 숫자 세 개
  const recap = buildRecap(view.stats);
  return ogMetadata(recap ? recapOgFacts(recap, view.concept) : ogFacts(view), await requestOrigin());
}

export default async function SharedRecapPage({ params }: Props) {
  const { token } = await params;
  const view = await loadSharedView(getRepo(), token);
  if (!view) notFound();
  const recap = withAi(buildRecap(view.stats), view.report);
  const page = (
    <PageFrame width="page">
      {view.report && (
        <nav className="-mb-5">
          <Link href={`/s/${token}`} className="inline-flex min-h-11 items-center text-base text-ink-soft underline-offset-4 hover:underline">
            ← 리포트 보기
          </Link>
        </nav>
      )}
      {recap ? <RecapView recap={recap} stats={view.stats} concept={view.concept} link /> : <RecapEmpty />}
      <Link href="/try" className={buttonVariants({ variant: "outline", size: "lg", className: "md:min-w-64 md:justify-self-center" })}>
        우리 방도 결산해 보기
      </Link>
    </PageFrame>
  );
  if (!recap) return page;
  return (
    <RecapStage
      recap={recap}
      people={topPeople(view.stats, 8).people}
      pair={view.concept === "couple"}
      link
      more={{ href: "/try", label: "우리 방도 결산해 보기" }}
    >
      {page}
    </RecapStage>
  );
}
