// 리포트 완성 알림(v4.0, 2026-12-22 사용자: "권장 작업들 다 작업해줘"). 이 탭이 열려 있는 동안만 된다: 화면이 하던 폴링이 끝난 것을 알면 이 브라우저가
// 알림을 띄운다. 서버 푸시가 아니라서 탭을 닫으면 오지 않는다(DB·새 비밀값이 없다). 알림에는 이름·대화·제목을 싣지 않는다(잠금 화면에 보인다).
// 안드로이드 크롬은 new Notification을 막아서 서비스 워커(public/sw.js, ShareWorker가 등록)로 띄운다. iOS 사파리·카톡 인앱 브라우저는 알림이 없어 버튼을 숨긴다
import { guideOs, isAndroid } from "./device";

const PREF_KEY = "analytalk:done-alert";

export type AlertState = "unsupported" | "off" | "on" | "blocked";

/** 다 끝난 리포트 상태 → 알림 글과 눌렀을 때 갈 주소. 화면(대화 홈)의 말과 맞춘다 */
export function doneAlert(id: string, status: string): { title: string; body: string; url: string } {
  const home = `/c/${encodeURIComponent(id)}`;
  return status === "done" || status === "partial"
    ? { title: "리포트가 다 됐어요", body: "눌러서 바로 읽어 보세요.", url: `${home}/report` }
    : { title: "리포트를 끝내지 못했어요", body: "눌러서 어떻게 됐는지 확인해 주세요.", url: home };
}

/** 이 브라우저가 알림을 띄울 수 있고, 켜 두었는지 */
export function alertState(): AlertState {
  if (typeof window === "undefined" || !("Notification" in window) || !window.isSecureContext) return "unsupported";
  if (guideOs(navigator.userAgent, navigator.maxTouchPoints) === "ios") return "unsupported";
  if (isAndroid(navigator.userAgent) && !("serviceWorker" in navigator)) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission !== "granted") return "off";
  try {
    return localStorage.getItem(PREF_KEY) === "1" ? "on" : "off";
  } catch {
    return "off";
  }
}

function remember(on: boolean): void {
  try {
    if (on) localStorage.setItem(PREF_KEY, "1");
    else localStorage.removeItem(PREF_KEY);
  } catch {
    // 저장소를 못 쓰는 브라우저: 이번 화면에서만 꺼진 것으로 남는다
  }
}

/** [다 되면 알려 주기]. 누른 자리에서만 부른다(권한 창은 사람이 누른 때만 뜬다) */
export async function turnOnAlert(): Promise<AlertState> {
  if (Notification.permission === "default") await Notification.requestPermission();
  if (Notification.permission === "granted") remember(true);
  return alertState();
}

export function turnOffAlert(): AlertState {
  remember(false);
  return alertState();
}

/** 알림을 띄운다. 켜 두지 않았거나 띄우지 못하면 false(탭 제목이 바뀌는 것으로 남는다) */
export async function showDoneAlert(id: string, status: string): Promise<boolean> {
  if (alertState() !== "on") return false;
  const { title, body, url } = doneAlert(id, status);
  const options: NotificationOptions = { body, icon: "/icons/icon-192.png", tag: `analytalk-${id}`, data: { url } };
  try {
    if (isAndroid(navigator.userAgent)) {
      const registration = await navigator.serviceWorker.getRegistration("/");
      if (!registration) return false;
      await registration.showNotification(title, options);
      return true;
    }
    const n = new Notification(title, options);
    n.onclick = () => {
      window.focus();
      n.close();
      window.location.assign(url);
    };
    return true;
  } catch {
    return false;
  }
}
