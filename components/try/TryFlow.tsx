"use client";

// /try 초대 없이 통계 체험(v4.0, 2026-12-22 사용자: "권장 작업들 다 작업해줘"): 파일 → 이름 정리 → 연말결산(10월~이듬해 2월 대화)과 전체 통계.
// 모두 이 브라우저(Worker) 안에서 끝난다: 페이로드를 만들지 않고 서버·AI·DB를 부르지 않아 비용이 없고, 탭을 닫으면 사라진다.
// 공유 링크는 없다(서버에 남기지 않으므로). 대신 카드마다 이미지로 저장해 보낸다. AI 리포트는 초대 코드가 있어야 한다고 맨 아래에 알린다
import Link from "next/link";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { PageFrame } from "@/components/episode/PageState";
import { RecapStage } from "@/components/recap/RecapStage";
import { RecapView } from "@/components/recap/RecapView";
import { Highlight } from "@/components/scrap/Highlight";
import { Paper } from "@/components/scrap/Paper";
import { tapeAt } from "@/components/scrap/tilt";
import { personColor } from "@/components/stats/charts";
import { formatCount, topPeople } from "@/components/stats/format";
import { HighlightCards } from "@/components/stats/HighlightCards";
import { KpiPolaroids } from "@/components/stats/KpiPolaroids";
import { StatsDashboard } from "@/components/stats/StatsDashboard";
import { TitleCards } from "@/components/stats/TitleCards";
import { buttonVariants } from "@/components/ui/button";
import { excludedNames, initialNames, mergedGroups, nameMapOf, nameProblem, type NameState, nameTargets } from "@/components/upload/flow";
import { NamesStep } from "@/components/upload/NamesStep";
import { chatProblem, UploadStep } from "@/components/upload/UploadStep";
import { useSharedFiles } from "@/components/upload/useSharedFiles";
import { parseInWorker, trialInWorker } from "@/lib/client/worker";
import type { ParseResult } from "@/lib/parse/parse";
import type { Recap } from "@/lib/recap/build";
import type { ChatStats } from "@/lib/stats/compute";
import { highlightCards } from "@/lib/stats/highlights";
import { titleCards } from "@/lib/stats/titles";

type Result = { stats: ChatStats; recap: Recap | null };

const errorText = (error: unknown) => (error instanceof Error && error.message ? error.message : "브라우저에서 대화를 읽지 못했어요");

/** 결산과 전체 통계. 결산이 있으면 결산이 표지가 되고, 칭호는 결산 쪽에만 둔다(같은 칭호가 두 번 나오지 않게) */
export function TryResult({ stats, recap, invited, onReset }: Result & { invited: boolean; onReset: () => void }) {
  const pair = Object.keys(stats.byPerson).length <= 2;
  const people = Object.keys(stats.byPerson).length;
  // 단계가 바뀌면 제목으로 포커스를 옮긴다(StepFrame과 같다). 화면은 맨 위부터 보인다. 결산이 있으면 넘겨 보는 결산이 덮으며 포커스를 가져간다
  useEffect(() => {
    document.getElementById("recap-title")?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, []);
  const page = (
    <PageFrame width="page">
      <nav className="-mb-5">
        <button type="button" onClick={onReset} className="inline-flex min-h-11 items-center text-base text-ink-soft underline-offset-4 hover:underline">
          ← 다른 대화 올리기
        </button>
      </nav>
      {recap ? (
        <RecapView recap={recap} stats={stats} concept={pair ? "couple" : "group"} link={false} />
      ) : (
        <Paper as="header" tape={tapeAt(0)} className="grid gap-2 px-5 pt-7 pb-5">
          <h1 id="recap-title" tabIndex={-1} className="text-[1.75rem] leading-tight font-bold tracking-tight outline-none">
            <Highlight>숫자로 본 우리 방</Highlight>
          </h1>
          <p className="text-base text-ink-soft">{formatCount(people)}명의 대화를 이 브라우저 안에서 셌어요.</p>
        </Paper>
      )}

      <section aria-labelledby="try-stats" className="grid grid-cols-1 gap-6">
        <h2 id="try-stats" className="text-[1.375rem] leading-tight font-bold tracking-tight">
          <Highlight color="mint">{recap ? "전체 기간 통계" : "대화 통계"}</Highlight>
        </h2>
        <KpiPolaroids stats={stats} />
        <HighlightCards cards={highlightCards(stats)} stats={stats} />
        {!recap && <TitleCards cards={titleCards(stats)} colorOf={personColor(stats)} />}
        <StatsDashboard stats={stats} kind={pair ? "pair" : "group"} look="scrap" />
      </section>

      <Paper as="aside" aria-label="AI 리포트 안내" className="grid gap-3 px-5 py-5">
        <p className="text-[1.125rem] font-bold">AI 리포트도 받아 보세요</p>
        <p className="text-base">
          멤버마다 어떤 사람인지 실제 메시지를 인용해 써 주는 리포트예요. {invited ? "대화 파일을 한 번 더 고르면 돼요. 연말결산을 링크로 보내는 것도 거기서 돼요." : "비용이 들어서 초대 코드가 있어야 만들 수 있어요."}
        </p>
        <div className="flex flex-wrap gap-2">
          <Link href={invited ? "/new" : "/"} className={buttonVariants()}>
            {invited ? "AI 리포트 만들기" : "초대 코드 넣기"}
          </Link>
          <Link href="/demo" className={buttonVariants({ variant: "outline" })}>
            샘플 리포트 보기
          </Link>
        </div>
      </Paper>
    </PageFrame>
  );
  if (!recap) return page;
  return (
    <RecapStage recap={recap} people={topPeople(stats, 8).people} pair={pair} link={false}>
      {page}
    </RecapStage>
  );
}

export function TryFlow({ inApp, invited }: { inApp: boolean; invited: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parse, setParse] = useState<ParseResult | null>(null);
  const [names, setNames] = useState<NameState>({ names: {}, sameAs: {}, excluded: [] });
  const [result, setResult] = useState<Result | null>(null);
  const targets = useMemo(() => (parse ? nameTargets(parse) : []), [parse]);
  const problem = parse ? nameProblem(names, targets) : null;

  /** 비동기 단계 하나. 실패하면 문구를 보여 주고 그 자리에 남는다 */
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const onFiles = (files: File[]) =>
    run(async () => {
      const r = await parseInWorker(files);
      const bad = chatProblem(r);
      if (bad) throw new Error(bad);
      setParse(r);
      setNames(initialNames(nameTargets(r)));
      setResult(null);
    });
  useSharedFiles((files) => void onFiles(files), setError);

  const count = () =>
    run(async () => {
      if (!parse || problem) return;
      const r = await trialInWorker({
        messages: parse.messages,
        map: nameMapOf(names, targets),
        merged: mergedGroups(names.sameAs),
        excluded: excludedNames(names, targets),
      });
      if (!r.ok) throw new Error("이름을 다시 확인해 주세요");
      setResult({ stats: r.stats, recap: r.recap });
    });

  const reset = () => {
    setError(null);
    setParse(null);
    setResult(null);
  };

  if (result) return <TryResult {...result} invited={invited} onReset={reset} />;

  let body: ReactNode;
  if (!parse) {
    body = (
      <UploadStep
        title="우리 방 통계 보기"
        description="초대 코드 없이 바로 볼 수 있어요. 대화는 이 브라우저 안에서만 읽고 서버로 아무것도 보내지 않아요. 탭을 닫으면 사라져요."
        inApp={inApp}
        busy={busy}
        error={error}
        onFiles={onFiles}
      />
    );
  } else {
    body = (
      <NamesStep
        parse={parse}
        targets={targets}
        state={names}
        problem={problem}
        busy={busy}
        note="아래 이름이 통계 카드에 보여요. 기본은 성을 뺀 카톡 이름이에요. 이름도 대화도 이 브라우저 밖으로 나가지 않아요."
        onChange={setNames}
        onBack={reset}
        onNext={count}
      />
    );
  }
  return (
    <main className="mx-auto grid w-full max-w-2xl gap-4 px-4 py-8">
      {!parse && (
        <nav className="-mb-2">
          <Link href="/" className="inline-flex min-h-11 items-center text-base text-ink-soft underline-offset-4 hover:underline">
            ← 처음 화면
          </Link>
        </nav>
      )}
      {body}
      {error && parse && (
        <p role="alert" className="text-base text-destructive">
          {error}
        </p>
      )}
    </main>
  );
}
