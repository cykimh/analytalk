"use client";

// 안드로이드 공유 받기 서비스 워커 등록(v3.19). 공유 목록에 뜨려면 홈 화면에 추가돼 있어야 하고, 공유한 파일은 이 서비스 워커가 받는다(public/sw.js).
// 공유 받기는 안드로이드만 되므로 다른 기기에는 등록하지 않는다. 그리는 것은 없다
import { useEffect } from "react";
import { isAndroid } from "@/lib/client/device";
import { SHARE_WORKER_URL } from "@/lib/client/sharedFiles";

export function ShareWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !isAndroid(navigator.userAgent)) return;
    navigator.serviceWorker.register(SHARE_WORKER_URL, { scope: "/", updateViaCache: "none" }).catch(() => undefined);
  }, []);
  return null;
}
