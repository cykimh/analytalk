"use client";

// /c/[id]/recap: 만든 사람이 보는 연말결산(v4.0). 대화 홈과 같은 API로 통계를 읽는다. 이 주소는 초대 코드가 있어야 열려서 주소를 그대로 보내지 않고,
// 오른쪽 위 [공유] 팝업(리포트 화면과 같은 ShareButton)에서 공유 링크를 만들어 [연말결산 보내기]로 보낸다. 카드 이미지는 여기서 바로 저장한다
import Link from "next/link";
import { useMemo } from "react";
import { useDoneAlert } from "@/components/episode/DoneAlert";
import { blocking, PageFrame, PageState } from "@/components/episode/PageState";
import { ShareButton } from "@/components/episode/SharePanel";
import { useConversation } from "@/components/episode/useConversation";
import { withAi } from "@/lib/recap/ai";
import { buildRecap } from "@/lib/recap/build";
import { topPeople } from "@/components/stats/format";
import { RecapStage } from "./RecapStage";
import { RecapEmpty, RecapView } from "./RecapView";

export function RecapReader({ id }: { id: string }) {
  const { conversation: c, error, reload } = useConversation(id);
  // 리포트를 쓰는 동안 결산을 보고 있어도 [다 되면 알려 주기]가 된다
  useDoneAlert(id, c?.report.status ?? "");
  const recap = useMemo(() => (c ? withAi(buildRecap(c.stats), c.report.content) : null), [c]);
  if (!c || blocking(error, true)) return <PageState error={error} onReload={reload} />;
  const page = (
    <PageFrame width="page">
      <nav className="-mb-5 flex items-center justify-between gap-3">
        <Link href={`/c/${id}`} className="inline-flex min-h-11 items-center text-base text-ink-soft underline-offset-4 hover:underline">
          ← 대화 홈
        </Link>
        <ShareButton id={id} conversation={c} onChanged={reload} />
      </nav>
      {recap ? <RecapView recap={recap} stats={c.stats} concept={c.concept} link={false} /> : <RecapEmpty />}
    </PageFrame>
  );
  if (!recap) return page;
  return (
    <RecapStage
      recap={recap}
      people={topPeople(c.stats, 8).people}
      pair={c.concept === "couple"}
      link={false}
      share={<ShareButton id={id} conversation={c} onChanged={reload} />}
    >
      {page}
    </RecapStage>
  );
}
