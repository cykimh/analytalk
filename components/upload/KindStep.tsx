"use client";

// 방 종류와 리포트 말투를 고른다. 2026-12-01 사용자: 선택지 아래 설명은 빼고(이름만), 결과가 궁금하면 샘플 리포트(/demo, 새 탭 — 이 화면의
// 파일·이름은 브라우저 메모리에만 있어 같은 탭에서 떠나면 사라진다)를 본다. 말투 옆에는 이모지(TONE_EMOJI).
// 방 종류는 개인톡·친구·가족 단톡 둘(PICKABLE_KINDS). 직장·팀은 리포트가 아직 열리지 않아(M3) 보이지 않는다.
// 말투는 모두 방 밖의 제3자가 바라본 컨셉이다(PICKABLE_TONES 순서 6개, 기본 잔소리하는 친구. v3.4 쌍욕하는 상사).
import { PICKABLE_TONES, type PickableTone, TONES } from "@/lib/llm/concepts";
import { type Kind, KIND_LABEL, PICKABLE_KINDS, TONE_EMOJI } from "./flow";
import { NextButton, StepFrame } from "./StepFrame";

export function KindStep({
  kind,
  tone,
  busy,
  onKind,
  onTone,
  onBack,
  onNext,
}: {
  kind: Kind;
  tone: PickableTone;
  busy: boolean;
  onKind: (kind: Kind) => void;
  onTone: (tone: PickableTone) => void;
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
          <div className="grid grid-cols-2 gap-2">
            {PICKABLE_TONES.map((t) => (
              <label key={t} className={radio}>
                <input type="radio" name="tone" value={t} checked={tone === t} onChange={() => onTone(t)} className="shrink-0" />
                <span className="min-w-0 font-medium">
                  <span aria-hidden="true" className="mr-1">
                    {TONE_EMOJI[t]}
                  </span>
                  {TONES[t].label}
                </span>
              </label>
            ))}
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
