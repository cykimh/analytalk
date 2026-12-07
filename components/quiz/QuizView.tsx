"use client";

// '누가 한 말일까?' 퀴즈 화면(v3.17): 공유 링크(/s/[token]/quiz)와 데모(/demo/quiz)가 쓴다. 문제는 서버가 lib/quiz/build로 만들어 넘긴다.
// 한 번에 한 문제: 리포트 속 실제 메시지(보낸 사람 자리는 '?')를 보여 주고 보기 중 하나를 누르면 바로 정답을 알린다 → [다음 문제] → 결과.
// 결과는 점수와 칭호(quizVerdict), [결과 공유](공유 시트, 없으면 링크 복사)·[리포트 보기]·[다시 풀기]. 점수는 어디에도 보내지 않는다.
// 움직임은 넣지 않는다(DESIGN.md). 정답·오답은 색만이 아니라 글자(정답·내 답)로도 알린다. 문제가 바뀌면 그 문제 제목으로 포커스를 옮긴다
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChatBubble, ChatRoom } from "@/components/scrap/ChatBubble";
import { Highlight } from "@/components/scrap/Highlight";
import { Paper } from "@/components/scrap/Paper";
import { tapeAt } from "@/components/scrap/tilt";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatAt, SERIES_TITLE } from "@/components/episode/model";
import { PageFrame } from "@/components/episode/PageState";
import { shareOrCopy } from "@/lib/client/share";
import { maskPasswords } from "@/lib/payload/mask";
import { type QuizQuestion, quizVerdict } from "@/lib/quiz/build";
import { cn } from "@/lib/utils";

export const QUIZ_TITLE = "누가 한 말일까?";

const SHARE_NOTICE = {
  shared: "공유했어요.",
  copied: "링크를 복사했어요. 카톡 대화방에 붙여 넣어 주세요.",
  failed: "복사하지 못했어요. 주소창의 주소를 길게 눌러 복사해 주세요.",
} as const;

export function QuizView({
  concept,
  questions,
  reportHref,
}: {
  concept: "group" | "couple";
  questions: QuizQuestion[];
  /** [리포트 보기]가 가는 곳(공유 화면·데모) */
  reportHref: string;
}) {
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  /** 처음 그릴 때는 포커스를 옮기지 않는다(페이지를 연 사람의 읽기 위치를 빼앗지 않게) */
  const moved = useRef(false);

  useEffect(() => {
    if (moved.current) heading.current?.focus();
  }, [at, done]);

  const total = questions.length;
  const q = questions[at];

  function pick(name: string) {
    if (picked !== null) return;
    setPicked(name);
    if (name === q.answer) setScore((s) => s + 1);
  }

  function next() {
    moved.current = true;
    setPicked(null);
    if (at + 1 >= total) setDone(true);
    else setAt(at + 1);
  }

  function again() {
    moved.current = true;
    setAt(0);
    setPicked(null);
    setScore(0);
    setDone(false);
    setNotice(null);
  }

  async function share() {
    const v = quizVerdict(score, total);
    const r = await shareOrCopy(window.location.href, `${QUIZ_TITLE} 나는 ${score}/${total} · ${v.title}`);
    if (r === "cancelled") return;
    setNotice({ text: SHARE_NOTICE[r], error: r === "failed" });
  }

  const backLink = (
    <nav>
      <Link href={reportHref} className="inline-flex min-h-11 items-center text-base text-ink-soft underline-offset-4 hover:underline">
        ← 리포트 보기
      </Link>
    </nav>
  );

  const cover = (
    <Paper as="header" tape={tapeAt(0)} className="grid gap-3 px-5 pt-7 pb-5">
      <p className="text-[0.8125rem] text-ink-soft">{SERIES_TITLE[concept]} · 리포트 속 실제 메시지</p>
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight">
        <Highlight>{QUIZ_TITLE}</Highlight>
      </h1>
      {total > 0 ? (
        <p className="text-base">
          리포트에 나온 실제 메시지예요. 보낸 사람을 맞혀 보세요. {total}문제이고, 리포트를 읽으면 답이 보이니 먼저 풀어 보세요.
        </p>
      ) : (
        <p className="text-base">이 리포트에는 퀴즈로 낼 만한 인용이 모자라요. 리포트를 바로 읽어 보세요.</p>
      )}
    </Paper>
  );

  if (total === 0) {
    return (
      <PageFrame width="page">
        {backLink}
        {cover}
        <Link href={reportHref} className={buttonVariants({ size: "lg", className: "md:min-w-64 md:justify-self-center" })}>
          리포트 보기
        </Link>
      </PageFrame>
    );
  }

  if (done) {
    const v = quizVerdict(score, total);
    return (
      <PageFrame width="page">
        {backLink}
        {cover}
        <Paper as="section" aria-labelledby="quiz-result" className="grid gap-4 px-5 pt-6 pb-5">
          <h2 id="quiz-result" ref={heading} tabIndex={-1} className="text-[1.375rem] leading-tight font-bold tracking-tight outline-none">
            <Highlight color="mint">결과</Highlight>
          </h2>
          <p className="text-[2.5rem] leading-none font-bold tabular-nums">
            {score} <span className="text-[1.5rem] text-ink-soft">/ {total}</span>
          </p>
          <div className="grid gap-1">
            <p className="text-[1.25rem] font-bold">
              <span aria-hidden>{v.emoji} </span>
              {v.title}
            </p>
            <p className="text-base text-ink-soft">{v.line}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="lg" onClick={share}>
              결과 공유
            </Button>
            <Link href={reportHref} className={buttonVariants({ size: "lg", variant: "outline" })}>
              리포트 보기
            </Link>
            <Button size="lg" variant="ghost" onClick={again}>
              다시 풀기
            </Button>
          </div>
          {notice && (
            <p role={notice.error ? "alert" : "status"} className={notice.error ? "text-base text-destructive" : "text-base text-ink-soft"}>
              {notice.text}
            </p>
          )}
        </Paper>
      </PageFrame>
    );
  }

  const correct = picked !== null && picked === q.answer;
  const time = formatAt(q.at).split(" ").filter(Boolean);
  return (
    <PageFrame width="page">
      {backLink}
      {cover}
      <Paper as="section" aria-labelledby="quiz-question" className="grid gap-4 px-5 pt-6 pb-5">
        <div className="grid gap-1">
          <p className="text-sm text-ink-soft tabular-nums">
            {at + 1} / {total} · 맞힌 문제 {score}개
          </p>
          <h2 id="quiz-question" ref={heading} tabIndex={-1} className="text-[1.25rem] leading-tight font-bold tracking-tight outline-none">
            {at + 1}번. 누가 한 말일까요?
          </h2>
        </div>
        <ChatRoom>
          <ChatBubble sender="?" time={time} dateTime={q.at}>
            {maskPasswords(q.quote)}
          </ChatBubble>
        </ChatRoom>
        <ul aria-label="보기" className="grid gap-2">
          {q.options.map((name) => {
            const isAnswer = picked !== null && name === q.answer;
            const isWrongPick = picked === name && name !== q.answer;
            return (
              <li key={name} className="grid">
                <Button
                  variant="outline"
                  size="lg"
                  aria-disabled={picked !== null}
                  onClick={() => pick(name)}
                  className={cn(
                    "h-auto min-h-12 justify-between gap-3 py-2.5 text-left whitespace-normal wrap-anywhere",
                    picked !== null && "cursor-default",
                    isAnswer && "border-ink bg-hl-mint hover:bg-hl-mint",
                    isWrongPick && "border-destructive text-destructive hover:text-destructive",
                  )}
                >
                  <span>{name}</span>
                  {isAnswer && <span className="shrink-0 text-sm font-bold">정답</span>}
                  {isWrongPick && <span className="shrink-0 text-sm font-bold">내 답</span>}
                </Button>
              </li>
            );
          })}
        </ul>
        <p role="status" className="min-h-6 text-base font-bold">
          {picked === null ? "" : correct ? "⭕ 맞혔어요!" : `❌ 아쉬워요. 정답: ${q.answer}`}
        </p>
        {picked !== null && (
          <Button size="lg" className="justify-self-start" onClick={next}>
            {at + 1 >= total ? "결과 보기" : "다음 문제"}
          </Button>
        )}
      </Paper>
    </PageFrame>
  );
}
