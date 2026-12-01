"use client";

// 한도 팝업(v3.4.1, 2026-12-01 사용자: "한도가 가득차서 안 되면 팝업 같은 걸로 나한테 문의하도록"). 새 리포트 만들기·[다시 쓰기]가
// 한도(전역 정지 423, 429 코드·주간·하루)에 걸리면 띄운다(lib/client/submit의 limit). 연락처는 공개 저장소·화면에 적지 않고
// 초대 코드를 준 운영자에게 문의하라고만 한다(코드를 받은 길로 연락한다). 네이티브 <dialog>(showModal): 포커스 가두기·Esc 닫기는 브라우저가 한다
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";

export const LIMIT_DIALOG_TEXT = {
  title: "지금은 리포트를 더 만들 수 없어요",
  contact: "더 필요하면 초대 코드를 준 운영자에게 문의해 주세요.",
  close: "확인",
} as const;

/** message가 있으면 열고, 닫으면(확인·Esc) onClose */
export function LimitDialog({ message, onClose }: { message: string | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (message !== null && !d.open) d.showModal();
    if (message === null && d.open) d.close();
  }, [message]);
  return (
    <dialog
      ref={ref}
      aria-labelledby="limit-dialog-title"
      aria-describedby="limit-dialog-body"
      onClose={onClose}
      className="paper-sheet m-auto w-[min(calc(100%-2rem),26rem)] bg-sheet p-5 text-ink backdrop:bg-ink/40"
    >
      <div className="grid gap-3">
        <h2 id="limit-dialog-title" className="text-[1.25rem] leading-tight font-bold tracking-tight">
          {LIMIT_DIALOG_TEXT.title}
        </h2>
        <div id="limit-dialog-body" className="grid gap-2 text-base leading-relaxed">
          {message && <p>{message}</p>}
          <p>{LIMIT_DIALOG_TEXT.contact}</p>
        </div>
        <form method="dialog" className="pt-1">
          <Button type="submit" className="w-full">
            {LIMIT_DIALOG_TEXT.close}
          </Button>
        </form>
      </div>
    </dialog>
  );
}
