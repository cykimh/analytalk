// /demo/recap: 데모 대화(가짜 단톡방 lib/demo)로 만든 연말결산(v4.0). 로그인 없이 운영에서도 열린다(noindex)
import type { Metadata } from "next";
import Link from "next/link";
import { PageFrame } from "@/components/episode/PageState";
import { RecapStage } from "@/components/recap/RecapStage";
import { RecapView } from "@/components/recap/RecapView";
import { topPeople } from "@/components/stats/format";
import { buttonVariants } from "@/components/ui/button";
import { DEMO_RECAP_YEAR, demoReport, demoStats } from "@/lib/demo/report";
import { recapOgFacts } from "@/lib/og/facts";
import { ogMetadata, requestOrigin } from "@/lib/og/metadata";
import { withAi } from "@/lib/recap/ai";
import { buildRecap } from "@/lib/recap/build";

// 데모 대화는 늘 결산할 만큼 있다(lib/recap/build.test가 본다)
const recap = withAi(buildRecap(demoStats, { year: DEMO_RECAP_YEAR })!, demoReport);

export async function generateMetadata(): Promise<Metadata> {
  return ogMetadata(recapOgFacts(recap, "group"), await requestOrigin(), { titlePrefix: "데모 · " });
}

export default function DemoRecapPage() {
  return (
    <RecapStage
      recap={recap}
      people={topPeople(demoStats, 8).people}
      pair={false}
      link
      notice="가짜 단톡방으로 만든 데모예요."
      more={{ href: "/try", label: "우리 방도 결산해 보기" }}
    >
      <PageFrame width="page">
        <nav className="-mb-5">
          <Link href="/demo" className="inline-flex min-h-11 items-center text-base text-ink-soft underline-offset-4 hover:underline">
            ← 데모 리포트
          </Link>
        </nav>
        <p role="note" className="rounded-lg border border-dashed border-ink/25 bg-sheet/80 p-3 text-base">
          데모 결산이에요. 가짜 단톡방(민지·철수·영희·지훈·수아)으로 만든 예시라 실제 사람·대화가 아니에요.
        </p>
        <RecapView recap={recap} stats={demoStats} concept="group" link />
        <Link href="/try" className={buttonVariants({ variant: "outline", size: "lg", className: "md:min-w-64 md:justify-self-center" })}>
          우리 방도 결산해 보기
        </Link>
      </PageFrame>
    </RecapStage>
  );
}
