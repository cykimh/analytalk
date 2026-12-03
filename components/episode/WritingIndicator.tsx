// v3.8(2026-12-03 사용자: "AI 리포트 생성 중일 때 만들고 있다는 로딩이나 애니메이션"): 리포트를 쓰는 동안(queued·running)
// 옅은 판 위에 파스텔 줄(테이프 색)이 차례로 그어졌다 지워지고 연필이 흔들린다. 움직임을 줄이는 설정이면 다 그은 줄과 멈춘 연필만 보인다(globals.css).
// 장식이라 aria-hidden이다. 지금 무엇을 하는지는 옆의 상태 줄 글자가 알린다
import { PenLine } from "lucide-react";

/** 그어지는 줄: 폭과 색(테이프 파스텔. 형광펜 색은 옅은 판 위에서 거의 안 보였다). 차례(0.6초 간격)는 배열 순서 */
const STROKES = [
  { width: "92%", color: "bg-tape-butter" },
  { width: "76%", color: "bg-tape-sky" },
  { width: "54%", color: "bg-tape-pink" },
] as const;

export function WritingIndicator() {
  return (
    <div aria-hidden data-testid="writing-indicator" className="relative grid gap-2.5 rounded-lg bg-muted py-3 pr-11 pl-3">
      {STROKES.map((s, i) => (
        <span
          key={i}
          className={`writing-stroke block h-2.5 rounded-full ${s.color}`}
          style={{ width: s.width, animationDelay: `${i * 0.6}s` }}
        />
      ))}
      <PenLine className="writing-pen absolute top-1/2 right-3 size-5 -translate-y-1/2 text-ink-soft" strokeWidth={2} />
    </div>
  );
}
