"use client";

// 업로드 흐름 한 단계의 틀: [← 이전](왼쪽 위) → 제목(단계가 바뀌면 포커스) → 내용 → [다음](오른쪽 아래).
// v3.6(2026-12-02 사용자): 보낼 내용 확인처럼 긴 단계에서도 [이전]이 바로 보이게 왼쪽 위로 옮겼다(모든 단계가 같은 자리)
// busy(Worker가 이름을 바꾸거나 페이로드를 만드는 중)이면 [이전]을 막는다: 앞 단계에서 값을 바꾸면 끝난 작업이 옛 값으로 덮는다
import { type ReactNode, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";

export function StepFrame({
  title,
  description,
  children,
  onBack,
  action,
  busy = false,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  onBack?: () => void;
  action?: ReactNode;
  busy?: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  return (
    <section aria-labelledby="step-title" className="paper-sheet grid min-w-0 gap-5 bg-sheet p-5">
      {onBack && (
        <Button variant="ghost" size="lg" onClick={onBack} disabled={busy} className="-mx-2 -my-1 justify-self-start px-2">
          <span aria-hidden="true">←</span>
          이전
        </Button>
      )}
      <header className="grid gap-1">
        <h2 id="step-title" ref={heading} tabIndex={-1} className="text-[1.375rem] leading-tight font-bold outline-none tracking-tight">
          {title}
        </h2>
        {description && <p className="text-base leading-relaxed text-muted-foreground">{description}</p>}
      </header>
      {children}
      {action && <footer className="flex flex-wrap items-center justify-end gap-2">{action}</footer>}
    </section>
  );
}

/** [다음]. 막힌 이유 문구가 있으면 describedBy로 버튼 설명에 묶는다 */
export function NextButton({ onClick, disabled, describedBy }: { onClick: () => void; disabled?: boolean; describedBy?: string }) {
  return (
    <Button size="lg" onClick={onClick} disabled={disabled} aria-describedby={describedBy}>
      다음
    </Button>
  );
}
