"use client";

// 이름 정리 다음에 무엇을 만들지 고른다(v4.3, 2026-12-22 사용자: "방종류와 말투대신에 그냥 결산만하고싶어"). 결산 철(recapYearFor)에만 [다음] 자리에 나온다.
// 결산만: 방 종류·말투·확인 단계 없이 바로 저장하고 대화 홈으로 간다. AI 리포트: 원래 순서(방 종류와 말투 → 보낼 내용 확인)로 간다
import { Button } from "@/components/ui/button";

export function MakeChoice({
  year,
  blocked,
  busy,
  onRecap,
  onReport,
}: {
  year: number;
  /** 이름에 문제가 있다. 까닭 문구(name-problem)는 이름 단계가 보인다 */
  blocked: boolean;
  busy: boolean;
  onRecap: () => void;
  onReport: () => void;
}) {
  const off = { disabled: blocked || busy, "aria-describedby": blocked ? "name-problem" : undefined };
  return (
    <section aria-labelledby="make-title" className="grid gap-5 border-t pt-5">
      <h3 id="make-title" className="text-[1.125rem] leading-tight font-bold tracking-tight">
        무엇을 만들까요?
      </h3>
      <div className="grid gap-2">
        <Button size="lg" onClick={onRecap} {...off}>
          {busy ? "만드는 중…" : `${year} 연말결산만 만들기`}
        </Button>
        <p className="text-base text-muted-foreground">
          바로 나오고 링크로 보낼 수 있어요. 이름과 횟수만 30일 동안 저장하고, 대화 내용은 보내지 않아요. AI도 쓰지 않아요.
        </p>
      </div>
      <div className="grid gap-2">
        <Button variant="outline" size="lg" onClick={onReport} {...off}>
          AI 리포트 만들기
        </Button>
        <p className="text-base text-muted-foreground">방 종류와 말투를 고르면 AI가 대화를 읽고 몇 분 동안 써요. 연말결산도 같이 나와요.</p>
      </div>
    </section>
  );
}
