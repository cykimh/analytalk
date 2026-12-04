// 리포트 표지의 종이 스티커 줄: 말투 → 기간 → 멤버 이름(v3.3: 모두, 줄바꿈. 20명을 넘는 드문 방만 '외 N명')
// v3.4: targets(이름 → 섹션 id)가 있으면 그 이름 칩은 그 사람 분석 카드로 가는 링크다(끝에 ↓). 누르는 영역은 44px 줄 높이(min-h-11)라
// 링크가 있는 줄은 칩 사이 세로 간격 대신 줄 높이가 간격이 된다. 움직임은 넣지 않는다(바로 이동, DESIGN.md)
import { Sticker } from "@/components/scrap/Sticker";
import { periodOf } from "@/components/stats/format";
import type { Tone } from "@/lib/llm/concepts";
import { toneLabel } from "@/lib/llm/toneLabel";

const MAX_NAME_STICKERS = 20;

export function CoverStickers({
  tone,
  concept,
  names,
  dailyCounts,
  targets,
}: {
  tone: Tone;
  /** v3.12: 애정은 방 종류마다 인물 이름이 다르다(개인톡이면 연애 상담사) */
  concept?: "group" | "couple";
  names: string[];
  dailyCounts: Record<string, number>;
  /** 이름 → 그 사람 분석 카드 id(memberTargets). 없거나 그 이름이 없으면 그냥 칩 */
  targets?: ReadonlyMap<string, string>;
}) {
  const period = periodOf(dailyCounts);
  const shown = names.slice(0, MAX_NAME_STICKERS);
  const more = names.length - shown.length;
  const linked = targets !== undefined && shown.some((name) => targets.has(name));
  let i = 0;
  return (
    <ul role="list" className={linked ? "flex min-w-0 flex-wrap items-center gap-x-1.5" : "flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-2"}>
      <li className="min-w-0">
        <Sticker index={i++}>
          {toneLabel(tone, concept)}
        </Sticker>
      </li>
      {period && (
        <li className="min-w-0">
          <Sticker index={i++} className="tabular-nums">
            {period.from === period.to ? period.from : `${period.from} ~ ${period.to}`}
          </Sticker>
        </li>
      )}
      {shown.map((name, k) => {
        const id = targets?.get(name);
        return (
          <li key={`${k}-${name}`} className="min-w-0">
            {id ? (
              <a
                href={`#${id}`}
                aria-label={`${name} 분석으로 이동`}
                className="inline-flex min-h-11 max-w-full items-center rounded-full hover:[&>.sticker]:border-ink/45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
              >
                <Sticker
                  index={i++}
                  trailing={
                    // 이미지로 저장할 때는 빠진다(captureImage)
                    <span aria-hidden data-capture-skip className="shrink-0 text-ink-soft">
                      ↓
                    </span>
                  }
                >
                  {name}
                </Sticker>
              </a>
            ) : (
              <Sticker index={i++}>
                {name}
              </Sticker>
            )}
          </li>
        );
      })}
      {more > 0 && (
        <li className="min-w-0">
          <Sticker index={i++}>
            외 {more}명
          </Sticker>
        </li>
      )}
    </ul>
  );
}
