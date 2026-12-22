"use client";

// 리포트를 쓰는 동안 AI 리포트 카드에 붙는 [다 되면 알려 주기](v4.0). 이 탭이 열려 있을 때만 되므로 켠 뒤에 그 말을 같이 보인다.
// 알림을 못 띄우는 브라우저(iOS 사파리·카톡 인앱)에서는 버튼이 없다. 켜지 않았어도 다른 탭을 보는 사이에 끝나면 탭 제목이 바뀐다(useDoneAlert)
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { type AlertState, alertState, doneAlert, showDoneAlert, turnOffAlert, turnOnAlert } from "@/lib/client/doneAlert";
import { isActive } from "./model";

/** 이 화면에서 쓰는 중(active)이던 리포트가 끝나면 한 번, 보고 있지 않을 때만 알린다. 돌아오면 탭 제목을 되돌린다 */
export function useDoneAlert(id: string, status: string): void {
  const wasActive = useRef(false);
  useEffect(() => {
    if (isActive(status)) {
      wasActive.current = true;
      return;
    }
    if (!wasActive.current) return;
    wasActive.current = false;
    if (document.visibilityState === "visible" && document.hasFocus()) return;
    void showDoneAlert(id, status);
    const before = document.title;
    const changed = `${doneAlert(id, status).title} · analytalk`;
    document.title = changed;
    const restore = () => {
      if (document.visibilityState !== "visible") return;
      if (document.title === changed) document.title = before;
      window.removeEventListener("focus", restore);
      document.removeEventListener("visibilitychange", restore);
    };
    window.addEventListener("focus", restore);
    document.addEventListener("visibilitychange", restore);
  }, [id, status]);
}

export function DoneAlertButton() {
  // 권한은 서버가 알 수 없어 그린 뒤에 읽는다
  const [state, setState] = useState<AlertState>("unsupported");
  useEffect(() => setState(alertState()), []);

  if (state === "unsupported") return null;
  if (state === "blocked") {
    return <p className="text-base text-muted-foreground">이 브라우저에서 알림이 막혀 있어요. 사이트 설정에서 알림을 허용하면 다 됐을 때 알려 드려요.</p>;
  }
  if (state === "off") {
    return (
      <Button variant="outline" className="justify-self-start" onClick={async () => setState(await turnOnAlert())}>
        다 되면 알려 주기
      </Button>
    );
  }
  return (
    <p className="text-base">
      다 되면 알림을 보낼게요. 이 탭은 열어 두세요.{" "}
      <button type="button" className="min-h-11 px-1 underline underline-offset-4" onClick={() => setState(turnOffAlert())}>
        알림 끄기
      </button>
    </p>
  );
}
