// /s/[token]/quiz: 공유 링크로 여는 '누가 한 말일까?' 퀴즈(v3.17). 공유 화면과 같은 토큰·같은 데이터(loadSharedView)에서
// 리포트 속 인용으로 코드가 문제를 만든다(lib/quiz/build, AI·DB 쓰기 없음). 폐기·만료·삭제된 토큰이면 공유 화면과 같은 404
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { QuizView } from "@/components/quiz/QuizView";
import { ogFacts } from "@/lib/og/facts";
import { ogMetadata, requestOrigin } from "@/lib/og/metadata";
import { buildQuiz, QUIZ_OG_DESCRIPTION } from "@/lib/quiz/build";
import { loadSharedView } from "@/lib/server/handlers/shares";
import { getRepo } from "@/lib/server/repo";

// 캐시하지 않는다. 요청마다 공유 상태를 다시 읽어 폐기·삭제가 바로 반영된다
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const view = await loadSharedView(getRepo(), token);
  if (!view) return { title: "공유된 리포트 · analytalk", robots: { index: false, follow: false } };
  // 미리보기에는 이름을 넣지 않는다(R4): 연재 제목·말투와 퀴즈 안내 한 줄
  return ogMetadata({ ...ogFacts(view), description: QUIZ_OG_DESCRIPTION }, await requestOrigin(), { titlePrefix: "누가 한 말일까? · " });
}

export default async function SharedQuizPage({ params }: Props) {
  const { token } = await params;
  const view = await loadSharedView(getRepo(), token);
  if (!view) notFound();
  const questions = view.report ? buildQuiz(view.report, view.stats.byPerson) : [];
  return <QuizView concept={view.concept} questions={questions} reportHref={`/s/${token}`} />;
}
