"use client";

// 방 종류와 리포트 말투를 고른다. 2026-12-01 사용자: 선택지 아래 설명은 빼고(이름만), 결과가 궁금하면 샘플 리포트(/demo, 새 탭 — 이 화면의
// 파일·이름은 브라우저 메모리에만 있어 같은 탭에서 떠나면 사라진다)를 본다. 말투 옆에는 이모지(TONE_EMOJI).
// 방 종류는 개인톡·친구·가족 단톡 둘(PICKABLE_KINDS). 직장·팀은 리포트가 아직 열리지 않아(M3) 보이지 않는다.
// 말투는 모두 방 밖의 제3자가 바라본 컨셉이다.
// v3.7(2026-12-02 사용자 "위로부터 쌍욕까지 매운맛 강도로 선택"): 말투 대신 맵기 5단계(SPICE_LADDER)를 한 줄에 하나씩 순한 것 → 매운 것 순서로.
// 줄은 이름만: 이모지 + 단계 이름(굵게) · 인물 이름(예: 🌶️ 매운맛 · 팩폭하는 친구). 기본은 보통맛(잔소리하는 친구).
// 2열이면 다섯이 1|2 / 3|4 / 5로 지그재그가 되어 순서가 안 읽혀서 한 열로 둔다
// v3.10(2026-12-03 사용자 "맵기 말고 위로·중계·잔소리·매운맛·쌍욕으로, 추가로 애정"): 제목 "방 종류와 말투", 묶음 이름 "말투", 6단계(TONE_LADDER).
// 줄은 이모지 + 단계 이름(굵게) · 짧은 인물(LADDER_WHO, 예: 🙄 잔소리 · 오랜 친구). 기본은 잔소리 그대로
// v3.12: 애정 줄의 인물은 고른 방 종류를 따른다(개인톡 → 연애 상담사, 단톡 → 팬클럽 회장)
// v4.0(2026-12-22 사용자 "연말결산이랑 올해 recap 으로"): 결산 철(마지막 대화가 10월~이듬해 2월)이면 맨 아래에 '분석 기간' 칸이 생긴다.
// 기본은 늘 전체(최근 5년까지)이고, 고르면 그해 대화만으로 연말결산 리포트를 쓴다. 철이 아니면 칸이 없다
import { MAX_ANALYSIS_MONTHS } from "@/lib/config";
import { LADDER_NAME, ladderWho, type PickableTone, TONE_LADDER } from "@/lib/llm/concepts";
import { conceptFor, type Kind, KIND_LABEL, PICKABLE_KINDS, TONE_EMOJI } from "./flow";
import { NextButton, StepFrame } from "./StepFrame";

export function KindStep({
  kind,
  tone,
  recapYear,
  yearOnly,
  busy,
  onKind,
  onTone,
  onYearOnly,
  onBack,
  onNext,
}: {
  kind: Kind;
  tone: PickableTone;
  /** 연말결산으로 고를 수 있는 해. null이면 기간 칸이 없다 */
  recapYear: number | null;
  yearOnly: boolean;
  busy: boolean;
  onKind: (kind: Kind) => void;
  onTone: (tone: PickableTone) => void;
  onYearOnly: (yearOnly: boolean) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const radio = "flex min-h-12 items-center gap-2.5 rounded-lg border bg-sheet px-3 py-2.5 text-base has-checked:border-foreground has-checked:bg-muted";
  return (
    <StepFrame title="방 종류와 말투" onBack={onBack} busy={busy} action={<NextButton onClick={onNext} disabled={busy} />}>
      <fieldset className="grid gap-2" disabled={busy}>
        <legend className="mb-2 text-base font-bold">방 종류</legend>
        <div className="grid grid-cols-2 gap-2">
          {PICKABLE_KINDS.map((k) => (
            <label key={k} className={radio}>
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => onKind(k)} className="shrink-0" />
              <span className="font-medium">{KIND_LABEL[k]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {kind !== "work" && (
        <fieldset className="grid gap-2" disabled={busy}>
          <legend className="mb-2 text-base font-bold">말투</legend>
          <div className="grid gap-2">
            {TONE_LADDER.map((t) => (
              <label key={t} className={radio}>
                <input type="radio" name="tone" value={t} checked={tone === t} onChange={() => onTone(t)} className="shrink-0" />
                <span className="min-w-0">
                  <span aria-hidden="true" className="mr-1">
                    {TONE_EMOJI[t]}
                  </span>
                  <span className="font-bold">{LADDER_NAME[t]}</span>
                  <span className="text-ink-soft"> · {ladderWho(t, conceptFor(kind))}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {kind !== "work" && recapYear !== null && (
        <fieldset className="grid gap-2" disabled={busy}>
          <legend className="mb-2 text-base font-bold">분석 기간</legend>
          <div className="grid gap-2">
            <label className={radio}>
              <input type="radio" name="range" checked={!yearOnly} onChange={() => onYearOnly(false)} className="shrink-0" />
              <span className="min-w-0">
                <span className="font-bold">전체</span>
                <span className="text-ink-soft"> · 최근 {MAX_ANALYSIS_MONTHS / 12}년까지</span>
              </span>
            </label>
            <label className={radio}>
              <input type="radio" name="range" checked={yearOnly} onChange={() => onYearOnly(true)} className="shrink-0" />
              <span className="min-w-0">
                <span className="font-bold">{recapYear}년만</span>
                <span className="text-ink-soft"> · 연말결산</span>
              </span>
            </label>
          </div>
        </fieldset>
      )}
      <p className="text-base">
        <a
          href="/demo"
          target="_blank"
          rel="noopener"
          className="inline-flex min-h-11 items-center font-medium underline underline-offset-4"
        >
          샘플 리포트 보기 ↗
        </a>
      </p>
      {busy && (
        <p role="status" className="text-base text-muted-foreground">
          보낼 내용을 만드는 중…
        </p>
      )}
    </StepFrame>
  );
}
