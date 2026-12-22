// '누가 더 ___?' 칭호 카드(v2.9): 하이라이트 아래, 흰 카드 한 장에 칭호를 한 줄씩(구분선) 쌓는다. 칭호는 lib/stats/titles가 통계로 정한다.
// 읽는 순서는 칭호·기준(dt) → 1위와 값(dd). 이모지는 장식(aria-hidden). 훅이 없어 서버·클라이언트 어디서나 쓴다
// v3.4: 1:1에서 큰 값이 이기는 칭호는 값 줄 아래 두 사람 색으로 나눈 막대(왼쪽이 1위, 장식)를 단다
import type { TitleCard } from "@/lib/stats/titles";
import { PALETTE, SplitBar } from "./charts";

/** id·heading: 한 화면에 두 묶음을 둘 때(연말결산의 이색 시상식)만 바꾼다 */
export function TitleCards({
  cards,
  colorOf = () => PALETTE.main,
  id = "report-titles",
  heading = "누가 더 ___?",
}: {
  cards: TitleCard[];
  colorOf?: (name: string) => string;
  id?: string;
  heading?: string;
}) {
  if (cards.length === 0) return null;
  return (
    <section aria-labelledby={id} className="grid min-w-0 grid-cols-1 gap-3">
      <p id={id} className="flex items-center gap-3 px-1 text-[0.875rem] font-bold text-ink-soft">
        {heading}
        <span aria-hidden className="h-px flex-1 bg-ink/15" />
      </p>
      <dl className="paper-sheet grid min-w-0 grid-cols-1 bg-sheet px-4 py-1">
        {cards.map((c) => (
          <div key={c.key} className="grid min-w-0 grid-cols-1 gap-0.5 border-t border-ink/10 py-3 first:border-t-0">
            <dt className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <span aria-hidden className="w-5 shrink-0 text-center text-[1.125rem] leading-none">
                {c.emoji}
              </span>
              <span className="text-base font-bold">{c.title}</span>
              <span className="text-[0.875rem] text-ink-soft">{c.desc}</span>
            </dt>
            <dd className="pl-7 text-[1.0625rem] leading-snug font-bold tabular-nums wrap-anywhere">
              {c.value}
              {c.split && <SplitBar className="mt-1.5" parts={c.split.map(([name, value]) => ({ value, color: colorOf(name) }))} />}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
