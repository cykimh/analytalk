// /demo/quiz: 데모 리포트(가짜 단톡방 lib/demo)로 만든 '누가 한 말일까?' 퀴즈(v3.17). 로그인 없이 운영에서도 열린다(noindex)
import type { Metadata } from "next";
import { QuizView } from "@/components/quiz/QuizView";
import { demoReport, demoStats } from "@/lib/demo/report";
import { ogFacts } from "@/lib/og/facts";
import { ogMetadata, requestOrigin } from "@/lib/og/metadata";
import { buildQuiz, QUIZ_OG_DESCRIPTION } from "@/lib/quiz/build";

export async function generateMetadata(): Promise<Metadata> {
  const facts = ogFacts({ concept: "group", tone: "fact", stats: demoStats, report: demoReport });
  return ogMetadata({ ...facts, description: QUIZ_OG_DESCRIPTION }, await requestOrigin(), { titlePrefix: "데모 · 누가 한 말일까? · " });
}

export default function DemoQuizPage() {
  return <QuizView concept="group" questions={buildQuiz(demoReport, demoStats.byPerson)} reportHref="/demo" />;
}
