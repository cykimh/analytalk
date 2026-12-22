"use client";

// 카드 하나를 PNG로 만들어 공유 시트로 보내거나 내려받는 동작(v3.3 ImageSave에서 v4.0에 떼어 냄). 리포트의 [이미지로 저장]과 연말결산이 같이 쓴다.
// 만드는 중에는 다른 카드를 시작하지 않는다. 그리는 사이 탭(사용자 동작)이 끝나 공유 시트가 막히면 pending을 두고, 화면이 [공유하기]를 보인다
import { useRef, useState } from "react";
import { deliver, fileNameFor, shareAgain } from "./captureImage";

export function useImageSave<K extends string | number>() {
  const [busy, setBusy] = useState<K | null>(null);
  const [message, setMessage] = useState("");
  const running = useRef(false);
  const [pending, setPending] = useState<{ blob: Blob; fileName: string; label: string } | null>(null);

  const doneText = (r: "shared" | "downloaded" | "cancelled", label: string) =>
    r === "downloaded" ? `${label} 카드를 저장했어요.` : r === "shared" ? `${label} 카드를 공유했어요.` : "";

  async function run(key: K, label: string, render: () => Promise<Blob>) {
    if (running.current) return;
    running.current = true;
    setBusy(key);
    setPending(null);
    setMessage(`${label} 카드를 만드는 중…`);
    try {
      const blob = await render();
      const fileName = fileNameFor(label);
      const result = await deliver(blob, fileName);
      if (result === "needs_tap") {
        setPending({ blob, fileName, label });
        setMessage(`${label} 카드를 만들었어요. [공유하기]를 눌러 보내세요.`);
      } else setMessage(doneText(result, label));
    } catch {
      setMessage("이미지를 만들지 못했어요. 한 번 더 눌러 주세요.");
    } finally {
      running.current = false;
      setBusy(null);
    }
  }

  // 누른 그 탭에서 바로 share를 부른다(await 앞에 다른 비동기 작업이 없어야 사용자 동작이 남는다)
  function shareNow() {
    if (!pending) return;
    const { blob, fileName, label } = pending;
    setPending(null);
    void shareAgain(blob, fileName).then((r) => setMessage(doneText(r, label)));
  }

  return { busy, message, pending: pending !== null, run, shareNow };
}
