"use client";

// /c/[id]/report: 검증을 통과해 저장된 리포트를 읽는다. 아직 쓰는 중이거나 못 쓴 리포트는 상태 카드와 [대화 홈에서 진행 보기]로 안내한다.
// 리포트(표지 → 폴라로이드 → 종합·멤버별·마무리 섹션 → 근거)는 #report-capture 안에 둔다
// v3.6(2026-12-02 사용자): 리포트 화면에서도 공유 링크를 만든다. 왼쪽 위 [← 대화 홈], 오른쪽 위 [공유](팝업, SharePanel.tsx의 ShareButton)
// v3.9(2026-12-03 사용자): 리포트를 다 읽은 자리(맨 아래, [이미지로 저장] 다음)에 후원 카드. 서버 페이지가 만든 카드(TipJar)를 tip으로 받는다
import Link from "next/link";
import type { ReactNode } from "react";
import { Paper } from "@/components/scrap/Paper";
import { tapeAt } from "@/components/scrap/tilt";
import { KpiPolaroids } from "@/components/stats/KpiPolaroids";
import { buttonVariants } from "@/components/ui/button";
import { CoverStickers } from "./CoverStickers";
import { useDoneAlert } from "./DoneAlert";
import { ImageSave } from "./ImageSave";
import { AI_NOTICE, type ConversationView, isActive, memberTargets, personSections, reportPhase, SAFETY_HELP, SERIES_TITLE } from "./model";
import { blocking, PageFrame, PageState, ReportCapture } from "./PageState";
import { ReportView } from "./ReportView";
import { ShareButton } from "./SharePanel";
import { useConversation } from "./useConversation";
import { WritingIndicator } from "./WritingIndicator";

/** 불러온 대화로 그린 리포트 화면(데이터는 ReportReader·dev 미리보기가 넣는다) */
export function ReportReaderView({
  id,
  conversation: c,
  onChanged = async () => {},
  tip,
}: {
  id: string;
  conversation: ConversationView;
  /** 공유 링크를 만들거나 폐기한 뒤 대화를 다시 읽는다 */
  onChanged?: () => Promise<void>;
  /** 리포트가 있을 때 맨 아래에 두는 후원 카드(송금 링크 env가 없으면 없다) */
  tip?: ReactNode;
}) {
  const { status, content } = c.report;

  return (
    <PageFrame width="report">
      <nav className="-mb-5 flex items-center justify-between gap-3">
        <Link href={`/c/${id}`} className="inline-flex min-h-11 items-center text-base text-ink-soft underline-offset-4 hover:underline">
          ← 대화 홈
        </Link>
        <ShareButton id={id} conversation={c} onChanged={onChanged} />
      </nav>

      {content ? (
        <>
          {status === "partial" && (
            <p role="note" className="rounded-lg border border-dashed border-ink/25 bg-sheet/80 p-3 text-base">
              일부 문단만 남았어요. 대화 홈에서 [다시 쓰기]로 다시 쓸 수 있어요.
            </p>
          )}
          <ReportCapture>
            <ReportView
              content={content}
              stats={c.stats}
              kicker={`${SERIES_TITLE[c.concept]} · ${AI_NOTICE}`}
              fallbackTitle={SERIES_TITLE[c.concept]}
              stickers={
                <CoverStickers
                  tone={c.tone}
                  concept={c.concept}
                  names={c.displayNames}
                  dailyCounts={c.stats.dailyCounts}
                  targets={memberTargets(content.sections, c.stats.byPerson)}
                />
              }
              snapshot={<KpiPolaroids stats={c.stats} />}
            />
          </ReportCapture>
          <ImageSave people={personSections(content.sections, c.stats.byPerson)} />
          {tip}
        </>
      ) : (
        <Paper tilt="left" tape={tapeAt(0)} className="grid gap-3 pt-6 text-base">
          <p className="text-base font-bold">리포트 · {reportPhase(status, false)}</p>
          {isActive(status) && <WritingIndicator />}
          {status === "safety" && <p>{SAFETY_HELP}</p>}
          <Link href={`/c/${id}`} className={buttonVariants({ variant: "outline", className: "justify-self-start" })}>
            대화 홈에서 진행 보기
          </Link>
        </Paper>
      )}
    </PageFrame>
  );
}

export function ReportReader({ id, tip }: { id: string; tip?: ReactNode }) {
  const { conversation, error, reload } = useConversation(id);
  useDoneAlert(id, conversation?.report.status ?? "");
  if (blocking(error, conversation !== null)) return <PageState error={error} onReload={reload} />;
  return <ReportReaderView id={id} conversation={conversation!} onChanged={reload} tip={tip} />;
}
