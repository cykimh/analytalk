"use client";

// 안드로이드 공유 목록으로 들어온 파일(v3.19)을 처음 한 번만 꺼낸다(개발 모드의 effect 두 번 실행에도). 업로드(/new)와 무료 체험(/try, v4.0)이 같이 쓴다.
// 주소의 ?shared는 지운다(새로 고침에 다시 뜨지 않게). 받은 파일이 없는데 공유로 왔으면 까닭을 알려 주고 파일 고르기에 남는다
import { useEffect, useRef } from "react";
import { sharedProblem, takeSharedFiles } from "@/lib/client/sharedFiles";

export function useSharedFiles(onFiles: (files: File[]) => void, onProblem: (text: string | null) => void): void {
  const took = useRef(false);
  useEffect(() => {
    if (took.current) return;
    took.current = true;
    const param = new URLSearchParams(window.location.search).get("shared");
    if (param !== null) window.history.replaceState(null, "", window.location.pathname);
    void takeSharedFiles()
      .catch(() => [] as File[])
      .then((files) => {
        if (files.length > 0) onFiles(files);
        else onProblem(sharedProblem(param, 0));
      });
    // 두 콜백은 처음 그릴 때의 것으로 충분하다(상태 setter만 쓴다)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
