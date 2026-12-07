// /s/[token] 공유 화면 본문: 리포트(표지 → 폴라로이드 → 섹션 → 근거)가 #report-capture 안이고 [나도 해보기]만 그 바깥 아래다.
// 리포트가 없으면(쓰는 중·실패) 표지 + 안내만 보인다. 훅이 없어 서버 컴포넌트에서 그린다(dev 미리보기·/demo도 같은 것을 쓴다).
// v2.8: notice가 있으면(/demo의 "가짜 대화로 만든 데모예요") 리포트 위 바깥에 둔다(DESIGN.md: 알림은 위쪽 바깥)
// v3.17: quiz가 있으면 notice 다음, 리포트 위 바깥에 '누가 한 말일까?' 퀴즈 안내(QuizInvite)
import Link from "next/link";
import type { ReactNode } from "react";
import { Highlight } from "@/components/scrap/Highlight";
import { Paper } from "@/components/scrap/Paper";
import { tapeAt } from "@/components/scrap/tilt";
import { KpiPolaroids } from "@/components/stats/KpiPolaroids";
import { buttonVariants } from "@/components/ui/button";
import type { Tone } from "@/lib/llm/concepts";
import type { StoredReport } from "@/lib/llm/schema";
import type { ChatStats } from "@/lib/stats/compute";
import { CoverStickers } from "./CoverStickers";
import { ImageSave } from "./ImageSave";
import { AI_NOTICE, memberTargets, personSections, SERIES_TITLE } from "./model";
import { PageFrame, ReportCapture } from "./PageState";
import { ReportView } from "./ReportView";

/** lib/server/handlers/shares의 SharedView와 같은 모양 */
export interface SharedReportData {
  concept: "group" | "couple";
  tone: Tone;
  displayNames: string[];
  stats: ChatStats;
  report: StoredReport | null;
}

/**
 * v3.17 '누가 한 말일까?' 퀴즈 안내(리포트 위 바깥). 리포트를 읽으면 인용 옆 이름으로 답이 보여서 먼저 풀도록 맨 위에 둔다.
 * 문제 수는 서버가 lib/quiz/build로 센 값이다(0이면 안내가 없다)
 */
function QuizInvite({ href, count }: { href: string; count: number }) {
  return (
    <Paper as="aside" aria-label="퀴즈" className="grid gap-3 px-5 py-4 lg:max-w-[44rem]">
      <p className="text-[1.125rem] font-bold">
        <span aria-hidden>🕵️ </span>누가 한 말일까?
      </p>
      <p className="text-base">리포트에 나온 실제 메시지와 방 기록으로 만든 {count}문제 퀴즈예요. 리포트를 읽으면 답이 보이니 먼저 풀어 보세요.</p>
      <Link href={href} className={buttonVariants({ className: "justify-self-start" })}>
        퀴즈 풀기
      </Link>
    </Paper>
  );
}

export function SharedReport({ view, notice, quiz }: { view: SharedReportData; notice?: ReactNode; quiz?: { href: string; count: number } }) {
  const kicker = `${SERIES_TITLE[view.concept]} · ${AI_NOTICE}`;
  // 리포트가 있으면 이름 칩이 그 사람 분석 카드로 간다(v3.4)
  const targets = view.report ? memberTargets(view.report.sections, view.stats.byPerson) : undefined;
  const stickers = <CoverStickers tone={view.tone} concept={view.concept} names={view.displayNames} dailyCounts={view.stats.dailyCounts} targets={targets} />;
  const snapshot = <KpiPolaroids stats={view.stats} />;
  return (
    <PageFrame width="report">
      {notice}
      {view.report && quiz && quiz.count > 0 && <QuizInvite href={quiz.href} count={quiz.count} />}
      <ReportCapture>
        {view.report ? (
          <ReportView
            content={view.report}
            stats={view.stats}
            kicker={kicker}
            fallbackTitle={SERIES_TITLE[view.concept]}
            stickers={stickers}
            snapshot={snapshot}
          />
        ) : (
          <>
            <Paper as="header" tilt="left" tape={tapeAt(0)} className="grid gap-3 px-5 pt-7 pb-5">
              <p className="text-[0.8125rem] text-ink-soft">{kicker}</p>
              <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight">
                <Highlight>{SERIES_TITLE[view.concept]}</Highlight>
              </h1>
              {stickers}
            </Paper>
            {snapshot}
            <Paper tilt="right" calm className="text-base">
              보여 줄 리포트가 없어요.
            </Paper>
          </>
        )}
      </ReportCapture>

      {view.report && <ImageSave people={personSections(view.report.sections, view.stats.byPerson)} />}

      <Link href="/" className={buttonVariants({ size: "lg", className: "md:min-w-64 md:justify-self-center" })}>
        나도 해보기
      </Link>
    </PageFrame>
  );
}
