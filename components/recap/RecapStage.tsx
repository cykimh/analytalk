"use client";

// 연말결산 화면의 두 겹(v4.1): 처음에는 넘겨 보는 결산(RecapDeck)이 화면을 덮고, [카드로 보기]를 누르면 뒤에 있던 카드 화면(RecapView)이 나온다.
// 카드 화면의 [▶ 결산 다시 재생](RecapReplay)이 다시 덮는다. 덮여 있는 동안 뒤 화면은 inert라 누르거나 읽히지 않는다
import { createContext, type ReactNode, useCallback, useContext, useState } from "react";
import { Button } from "@/components/ui/button";
import { RecapDeck, type RecapDeckProps } from "./RecapDeck";

const Reopen = createContext<(() => void) | null>(null);

export function RecapStage({ children, ...deck }: RecapDeckProps & { children: ReactNode }) {
  const [open, setOpen] = useState(true);
  const close = useCallback(() => {
    setOpen(false);
    // 카드 화면이 inert에서 풀린 다음에 제목으로 옮긴다
    requestAnimationFrame(() => {
      window.scrollTo(0, 0);
      document.getElementById("recap-title")?.focus({ preventScroll: true });
    });
  }, []);
  return (
    <Reopen value={() => setOpen(true)}>
      <div inert={open}>{children}</div>
      {open && <RecapDeck {...deck} onClose={close} />}
    </Reopen>
  );
}

/** 카드 화면 표지의 단추. 넘겨 보는 결산이 없는 곳에서는 그리지 않는다 */
export function RecapReplay() {
  const reopen = useContext(Reopen);
  if (!reopen) return null;
  return (
    <Button type="button" className="justify-self-start" onClick={reopen}>
      ▶ 결산 다시 재생
    </Button>
  );
}
