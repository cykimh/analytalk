"use client";

// /new 흐름: 파일 → (Worker) 파싱 → 읽은 내용·이름 정리(한 화면)(+분석에서 빼기, 봇·알 수 없음은 목록에 없다) → 방 종류·말투
// v4.3: 결산 철이면 이름 정리 다음에 무엇을 만들지 고른다(MakeChoice). [연말결산만 만들기]는 이름·횟수 통계만 보내고 바로 /c/[id]로 간다(AI 없음).
// → (Worker) 이름 적용·위험 신호 메시지 빼기·페이로드 → 보낼 내용 확인 → [리포트 만들기](페이로드만 보낸다) → /c/[id](대화 홈).
// 업로더 본인을 고르지 않는다: 리포트는 방 밖의 제3자가 본 이야기다.
// 원본 파일·파싱 결과·뺀 멤버·봇·위험 신호 메시지는 이 컴포넌트와 Worker(브라우저 메모리)에만 있다.
// v3.19: 안드로이드 공유 목록으로 들어오면(/new?shared=…) 서비스 워커가 이 기기에 잠깐 둔 파일을 꺼내(꺼내면서 지운다) 고른 파일처럼 바로 읽는다.
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { savePayload, sweepPayloads } from "@/lib/client/idb";
import { rememberSeries } from "@/lib/client/recent";
import { createRecap, createSeries, postJson, SUBMIT_TEXT } from "@/lib/client/submit";
import {
  buildInWorker,
  type BuildRequest,
  parseInWorker,
  recapInWorker,
  renameInWorker,
  retryBuildInput,
} from "@/lib/client/worker";
import { MAX_ANALYSIS_MONTHS, TOKENS_PER_CHAR } from "@/lib/config";
import { DEFAULT_TONE, type PickableTone } from "@/lib/llm/concepts";
import type { Payload } from "@/lib/payload/build";
import { cutBefore, cutOutsideYear, type SinceMonths } from "@/lib/payload/period";
import type { ParseResult } from "@/lib/parse/parse";
import Link from "next/link";
import { AdminLink } from "@/components/admin/AdminLink";
import { LimitDialog } from "@/components/LimitDialog";
import {
  conceptFor,
  defaultKind,
  excludedNames,
  includedRoots,
  initialNames,
  type Kind,
  mergedGroups,
  NAME_PROBLEM_TEXT,
  nameMapOf,
  nameProblem,
  type NameState,
  nameTargets,
  recapYearFor,
} from "./flow";
import { KindStep } from "./KindStep";
import { MakeChoice } from "./MakeChoice";
import { NamesStep } from "./NamesStep";
import { ReviewStep } from "./ReviewStep";
import { StepFrame } from "./StepFrame";
import { chatProblem, UploadStep } from "./UploadStep";
import { useSharedFiles } from "./useSharedFiles";

type Step = "upload" | "names" | "kind" | "review";
/** 첫 페이로드를 만든 입력. 413이면 retryBuildInput(input, maxTokens)로 한 번 다시 만든다. safetyDropped: 위험 신호로 뺀 메시지 수 */
type Built = {
  payload: Payload;
  input: Extract<BuildRequest, { inputBudget: number }>;
  safetyDropped: number;
  /** 분석 기간(최근 MAX_ANALYSIS_MONTHS개월, 연말결산이면 그해) 밖이라 빼는 메시지 수. 0이면 전체를 읽는다 */
  cut: number;
  /** 최근 5년에 두 사람이 안 남아 어쩔 수 없이 전체 기간으로 만들었다(확인 화면이 한 줄로 알린다) */
  wholeFallback: boolean;
};

const errorText = (error: unknown) => (error instanceof Error && error.message ? error.message : "브라우저에서 대화를 읽지 못했어요");

/** admin: 관리자 코드 세션이면 맨 아래에 [관리자 화면] 링크(v3.5) */
export function UploadFlow({ inApp, inputBudget, admin = false }: { inApp: boolean; inputBudget: number; admin?: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("upload");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 한도에 걸린 문구(운영자 문의 팝업, v3.4.1) */
  const [limit, setLimit] = useState<string | null>(null);
  const [parse, setParse] = useState<ParseResult | null>(null);
  const [kind, setKind] = useState<Kind>("group");
  const [tone, setTone] = useState<PickableTone>(DEFAULT_TONE);
  const [kindChosen, setKindChosen] = useState(false);
  /** v4.0 '올해만 · 연말결산'을 골랐는가. 고를 수 있는 해가 없으면(recapYear null) 보지 않는다 */
  const [yearOnly, setYearOnly] = useState(false);
  const [names, setNames] = useState<NameState>({ names: {}, sameAs: {}, excluded: [] });
  const [built, setBuilt] = useState<Built | null>(null);

  // 24시간 지난 재시도용 페이로드를 지운다(다른 대화를 올리러 왔을 때도)
  useEffect(() => {
    void sweepPayloads().catch(() => undefined);
  }, []);

  // v3.19 공유로 받은 파일을 바로 읽는다
  useSharedFiles((files) => void onFiles(files), setError);

  const targets = useMemo(() => (parse ? nameTargets(parse) : []), [parse]);
  const counts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const m of parse?.messages ?? []) if (m.sender !== null && m.kind !== "system") out[m.sender] = (out[m.sender] ?? 0) + 1;
    return out;
  }, [parse]);
  const problem = parse ? nameProblem(names, targets) : null;
  const recapYear = useMemo(() => (parse ? recapYearFor(parse, names, targets) : null), [parse, names, targets]);
  const excluded = useMemo(
    () => excludedNames(names, targets).map((name) => ({ name, count: counts[name] ?? 0 })).filter((e) => e.count > 0),
    [names, targets, counts],
  );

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
      setKind(defaultKind(nameTargets(r).length));
      setKindChosen(false);
      setTone(DEFAULT_TONE);
      setYearOnly(false);
      setNames(initialNames(nameTargets(r)));
      setBuilt(null);
      setStep("names");
    });

  /** 이름 단계 [다음]: Worker 없이 바로 검사해서 방 종류 단계로. 방 종류 기본값은 처음 들어올 때 남은 사람 수로 정한다 */
  const toKind = () => {
    if (problem) return;
    if (!kindChosen) setKind(defaultKind(includedRoots(names, targets).length));
    setError(null);
    setStep("kind");
  };

  /** [연말결산만 만들기]: 이름을 적용한 통계만 저장하고 대화 홈으로 간다. 성공하면 화면이 바뀔 때까지 버튼을 막아 둔다 */
  async function makeRecap() {
    if (!parse || problem || recapYear === null) return;
    setBusy(true);
    setError(null);
    try {
      const r = await recapInWorker({
        messages: parse.messages,
        map: nameMapOf(names, targets),
        merged: mergedGroups(names.sameAs),
        excluded: excludedNames(names, targets),
      });
      if (!r.ok) throw new Error(r.reason === "no_recap" ? SUBMIT_TEXT.noRecap : "이름을 다시 확인해 주세요");
      const made = await createRecap(r.stats, postJson("/api/recaps"));
      if (made.ok) {
        const concept = Object.keys(r.stats.byPerson).length <= 2 ? "couple" : "group";
        rememberSeries({ id: made.id, concept, recapYear, createdAt: Date.now() });
        router.push(`/c/${made.id}`);
        return;
      }
      setError(made.message);
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  }

  /** 방 종류·말투 [다음]: 이름을 적용하고(뺀 멤버·봇·위험 신호 메시지 제외) 페이로드를 만든다 */
  const prepare = () =>
    run(async () => {
      if (!parse) return;
      const r = await renameInWorker({
        messages: parse.messages,
        map: nameMapOf(names, targets),
        merged: mergedGroups(names.sameAs),
        excluded: excludedNames(names, targets),
      });
      if (!r.ok) throw new Error("이름을 다시 확인해 주세요");
      const input = {
        messages: r.messages,
        concept: conceptFor(kind),
        kind,
        tone,
        tokensPerChar: TOKENS_PER_CHAR,
        inputBudget,
        // 뺀 멤버·봇의 이름은 자주 쓰는 단어에서 거른다(페이로드에는 싣지 않는다)
        hiddenNames: r.hiddenNames,
      };
      // v4.0 연말결산: 그해 메시지만. 413 재빌드도 같은 input이라 같은 해다. 직장·팀은 고르는 칸이 없다
      if (yearOnly && recapYear !== null && kind !== "work") {
        const yearInput = { ...input, recapYear };
        const payload = await buildInWorker(yearInput);
        if (payload.members.length < 2) throw new Error(NAME_PROBLEM_TEXT.too_few);
        setBuilt({ payload, input: yearInput, safetyDropped: r.safetyDropped, cut: cutOutsideYear(r.messages, recapYear), wholeFallback: false });
        setStep("review");
        return;
      }
      // 분석 기간(v3.3 최종, 고르지 않는다): 대화가 5년보다 길면 마지막 메시지 기준 최근 60개월만, 아니면 전체.
      // 413 재빌드(retryBuildInput)도 같은 input이라 같은 기간이다. 그 기간에 두 사람이 안 남는 드문 방만 전체로 만든다
      let sinceMonths: SinceMonths = MAX_ANALYSIS_MONTHS;
      let cut = cutBefore(r.messages, MAX_ANALYSIS_MONTHS);
      let wholeFallback = false;
      let payload = await buildInWorker({ ...input, sinceMonths });
      if (payload.members.length < 2 && cut > 0) {
        sinceMonths = null;
        cut = 0;
        wholeFallback = true;
        payload = await buildInWorker({ ...input, sinceMonths });
      }
      // 위험 신호 메시지를 빼고 나니 한 사람만 남았으면 리포트를 만들 수 없다
      if (payload.members.length < 2) throw new Error(NAME_PROBLEM_TEXT.too_few);
      setBuilt({ payload, input: { ...input, sinceMonths }, safetyDropped: r.safetyDropped, cut, wholeFallback });
      setStep("review");
    });

  /**
   * [리포트 만들기]: 202·200이면 받아 준 페이로드를 이 브라우저에 두고 대화 홈으로 간다(진행은 거기서 보인다).
   * 413이면 한 번만 줄여 다시 보낸다. 성공하면 화면이 바뀔 때까지 버튼을 막아 둔다
   */
  async function create() {
    if (!built) return;
    setBusy(true);
    setError(null);
    try {
      const r = await createSeries(built.payload, {
        post: postJson("/api/conversations"),
        rebuild: (maxTokens) => buildInWorker(retryBuildInput(built.input, maxTokens)),
        save: savePayload,
      });
      if (r.ok) {
        // 시작 화면의 '내 연재'에서 다시 찾을 수 있게 이 브라우저에 id만 남긴다
        rememberSeries({ id: r.id, concept: built.payload.concept, tone, createdAt: Date.now() });
        router.push(`/c/${r.id}`);
        return;
      }
      setError(r.message);
      if (r.limit) setLimit(r.message);
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  }

  const back = (to: Step) => () => {
    setError(null);
    setStep(to);
  };

  const errorBox = error && step !== "upload" && (
    <p role="alert" className="text-base text-destructive">
      {error}
    </p>
  );

  let body: ReactNode;
  if (step === "upload" || !parse) {
    body = <UploadStep inApp={inApp} busy={busy} error={error} onFiles={onFiles} />;
  } else if (step === "names") {
    body = (
      <NamesStep
        parse={parse}
        targets={targets}
        state={names}
        problem={problem}
        busy={busy}
        note={recapYear === null ? undefined : "아래 이름이 결산·리포트와 공유 링크에 보여요. 기본은 성을 뺀 카톡 이름이에요."}
        choice={
          recapYear !== null && <MakeChoice year={recapYear} blocked={problem !== null} busy={busy} onRecap={makeRecap} onReport={toKind} />
        }
        onChange={setNames}
        onBack={back("upload")}
        onNext={toKind}
      />
    );
  } else if (step === "kind") {
    body = (
      <KindStep
        kind={kind}
        tone={tone}
        recapYear={recapYear}
        yearOnly={yearOnly}
        busy={busy}
        onKind={(k) => {
          setKind(k);
          setKindChosen(true);
        }}
        onTone={setTone}
        onYearOnly={setYearOnly}
        onBack={back("names")}
        onNext={prepare}
      />
    );
  } else if (step === "review" && built) {
    body = (
      <ReviewStep
        payload={built.payload}
        excluded={excluded}
        safetyDropped={built.safetyDropped}
        busy={busy}
        onBack={back("kind")}
        onCreate={create}
        cut={built.cut}
        wholeFallback={built.wholeFallback}
      />
    );
  }

  return (
    <main className="mx-auto grid w-full max-w-2xl gap-4 px-4 py-8">
      {/* v3.6(2026-12-02 사용자): 처음 화면으로 돌아가는 링크는 파일 고르기 단계에만(뒤 단계는 카드의 [← 이전]과 겹쳐 보여서 뺐다).
          이동 링크는 위쪽 바깥에 두고, 아래 카드와는 붙여 둔다(링크 터치 높이 44px는 그대로, 아래 여백만 줄인다) */}
      {(step === "upload" || !parse) && (
        <nav className="-mb-2">
          <Link href="/" className="inline-flex min-h-11 items-center text-base text-ink-soft underline-offset-4 hover:underline">
            ← 처음 화면
          </Link>
        </nav>
      )}
      {body}
      {errorBox}
      {admin && <AdminLink className="justify-self-start" />}
      <LimitDialog message={limit} onClose={() => setLimit(null)} />
    </main>
  );
}
